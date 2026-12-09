import {createHash} from 'node:crypto';
import {Router,raw} from 'express';
import Stripe from 'stripe';
import {z} from 'zod';
import type {Auth} from './auth.ts';
import type {Config} from './config.ts';
import {activePlan} from './domain.ts';
import {ApiError,conflict,forbidden,id,missing,scopedUser,unavailable} from './http.ts';
import {enqueue,notify,now} from './model.ts';
import type {Membership,Payment,State} from './model.ts';
import type {Store} from './store.ts';

const objectId=(item:string|{id:string}|null|undefined)=>typeof item==='string'?item:item?.id;
const date=(seconds:number)=>new Date(seconds*1000).toISOString();
const stripeKey=(...parts:string[])=>createHash('sha256').update(parts.join(':')).digest('hex');
const accepted=new Set([
  'checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed',
  'invoice.paid','invoice.payment_failed','invoice.finalized','invoice.voided','invoice.marked_uncollectible',
  'customer.subscription.updated','customer.subscription.deleted','charge.refunded','charge.dispute.created','charge.dispute.closed',
]);
const routed=z.object({userId:id,siteId:id,planId:id});
function identity(state:State,metadata:Stripe.Metadata|null,customerId:string|undefined) {
  const match=routed.safeParse(metadata);
  if(!match.success||!customerId) return null;
  const {userId,siteId,planId}=match.data;
  if(!state.stripeCustomers.some(entry=>entry.id===customerId&&entry.userId===userId&&entry.siteId===siteId)||
    !state.plans.some(plan=>plan.id===planId&&plan.siteId===siteId)) return null;
  return match.data;
}
function savePayment(state:State,payment:Payment) {
  const prior=state.payments.find(entry=>entry.id===payment.id);
  if(prior) Object.assign(prior,payment);
  else state.payments.push(payment);
  if(payment.status==='paid') notify(state,payment.userId,`payment:${payment.id}`,'Pago confirmado','Consulta el recibo en tus cuotas.');
}
function saveMembership(state:State,membership:Membership,canActivate:boolean) {
  const prior=state.memberships.find(entry=>entry.userId===membership.userId&&entry.siteId===membership.siteId);
  if(!prior) {
    if(canActivate) state.memberships.push(membership);
    return;
  }
  const previousIsSubscription=prior.providerId?.startsWith('sub_');
  const nextIsSubscription=membership.providerId?.startsWith('sub_');
  const oneTimeExpired=!previousIsSubscription&&!!prior.renewal&&prior.renewal<=now();
  if(prior.providerId===membership.providerId||canActivate&&(prior.status!=='active'||oneTimeExpired||nextIsSubscription&&!previousIsSubscription)) Object.assign(prior,membership);
}
function receipt(value:string|null|undefined) {
  if(!value) return undefined;
  const url=new URL(value);
  return url.protocol==='https:'&&['pay.stripe.com','invoice.stripe.com'].includes(url.hostname)?url.href:undefined;
}

export function billingService(config:Config,store:Store,auth:Auth,clientOverride?:Stripe) {
  const stripe=clientOverride??(config.stripeSecret?new Stripe(config.stripeSecret,{apiVersion:Stripe.API_VERSION,timeout:15_000,maxNetworkRetries:1}):null);
  const getStripe=()=> {
    if(!stripe) throw unavailable('El pago de prueba requiere configurar Stripe');
    return stripe;
  };
  const webhook=Router();
  webhook.post('/stripe/webhook',raw({type:'application/json',limit:'512kb'}),async(req,res)=>{
    const client=getStripe();
    const signature=req.header('Stripe-Signature');
    if(!signature||!Buffer.isBuffer(req.body)||!config.stripeWebhookSecret) throw new ApiError(400,'Firma de Stripe inválida');
    let event:Stripe.Event;
    try {event=client.webhooks.constructEvent(req.body,signature,config.stripeWebhookSecret);}
    catch {throw new ApiError(400,'Firma de Stripe inválida');}
    if(!/^evt_[a-zA-Z0-9_]{3,110}$/.test(event.id)) throw new ApiError(400,'Identificador de evento de Stripe inválido');
    if(event.livemode!==Boolean(config.stripeSecret?.includes('_live_'))) throw new ApiError(400,'El evento pertenece a otro entorno');
    if(!accepted.has(event.type)) return res.json({received:true});
    const object=z.object({id:z.string().regex(/^[A-Za-z0-9_]{3,160}$/)}).parse(event.data.object);
    await store.mutate(state=>{
      if(Object.hasOwn(state.stripeEvents,event.id)) return;
      state.stripeEvents[event.id]={type:event.type,at:now(),created:date(event.created||Math.floor(Date.now()/1000))};
      enqueue(state,`stripe:${event.id}`,'stripe',{type:event.type,id:object.id,eventId:event.id});
    });
    res.json({received:true});
  });
  const router=Router();
  router.post('/billing/checkout',async(req,res)=>{
    const {user,state}=await auth.access(req,res);
    if(user.role!=='Usuario') throw forbidden();
    const {planId}=z.strictObject({planId:id}).parse(req.body);
    const client=getStripe();
    const plan=state.plans.find(plan=>plan.id===planId&&activePlan(plan,user.siteId));
    if(!plan) throw missing();
    const existing=state.memberships.find(member=>member.userId===user.id&&member.siteId===user.siteId&&member.providerId?.startsWith('sub_')&&['active','trialing','past_due','unpaid','pending'].includes(member.status));
    if(existing&&plan.interval!=='once') throw conflict('Gestiona tu membresía desde el portal de pagos');
    const metadata={userId:user.id,siteId:user.siteId,planId};
    let customer=state.stripeCustomers.find(entry=>entry.userId===user.id&&entry.siteId===user.siteId)?.id;
    if(!customer) {
      const created=await client.customers.create({email:user.email,metadata:{userId:user.id,siteId:user.siteId}},{idempotencyKey:stripeKey('customer',user.id,user.siteId)});
      customer=await store.mutate(draft=>{
        scopedUser(draft,user.id,['Usuario']);
        const prior=draft.stripeCustomers.find(entry=>entry.userId===user.id&&entry.siteId===user.siteId);
        if(prior) return prior.id;
        draft.stripeCustomers.push({userId:user.id,siteId:user.siteId,id:created.id});
        return created.id;
      });
    }
    const recurring=plan.interval!=='once';
    const currency=plan.currency.toLowerCase();
    if(plan.stripePrice) {
      const price=await client.prices.retrieve(plan.stripePrice);
      if(!price.active||price.unit_amount!==plan.amount||price.currency!==currency||Boolean(price.recurring)!==recurring||
        (price.recurring&&(price.recurring.interval!==plan.interval||price.recurring.interval_count!==1))) throw unavailable('La tarifa requiere revisión en Stripe');
    }
    const line=plan.stripePrice?{price:plan.stripePrice,quantity:1}:{
      price_data:{currency,unit_amount:plan.amount,product_data:{name:plan.name},...(plan.interval==='once'?{}:{recurring:{interval:plan.interval}})},quantity:1,
    } satisfies Stripe.Checkout.SessionCreateParams.LineItem;
    const session=await client.checkout.sessions.create({
      mode:recurring?'subscription':'payment',customer,client_reference_id:user.id,line_items:[line],metadata,
      ...(recurring?{subscription_data:{metadata}}:{payment_intent_data:{metadata}}),
      success_url:`${config.origin}/app/cuotas?stripe=verificando&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:`${config.origin}/app/cuotas?stripe=cancelado`,
    },{idempotencyKey:stripeKey('checkout',user.id,user.siteId,plan.id,String(Math.floor(Date.now()/1_800_000)))});
    if(!session.url) throw unavailable('No hay una sesión de pago disponible');
    res.json({url:session.url});
  });
  router.get('/billing/return',async(req,res)=>{
    const {user,state}=await auth.access(req,res);
    if(user.role!=='Usuario') throw forbidden();
    const checkoutId=z.string().regex(/^cs_(?:test_|live_)?[a-zA-Z0-9_]{3,110}$/).parse(req.query.sessionId);
    const session=await getStripe().checkout.sessions.retrieve(checkoutId);
    const route=identity(state,session.metadata,objectId(session.customer));
    if(!route||route.userId!==user.id||route.siteId!==user.siteId) throw missing();
    const subscription=objectId(session.subscription);
    const membership=subscription?state.memberships.find(item=>item.providerId===subscription&&item.userId===user.id&&item.siteId===user.siteId):undefined;
    const payment=state.payments.find(item=>item.id===session.id&&item.userId===user.id&&item.siteId===user.siteId);
    res.json({status:payment?.status??(membership?.status==='active'?'paid':membership?.status??(session.status==='expired'?'failed':'pending'))});
  });
  router.post('/billing/portal',async(req,res)=>{
    const {user,state}=await auth.access(req,res);
    if(user.role!=='Usuario') throw forbidden();
    const customer=state.stripeCustomers.find(entry=>entry.userId===user.id&&entry.siteId===user.siteId);
    if(!customer) throw missing();
    const session=await getStripe().billingPortal.sessions.create({customer:customer.id,return_url:`${config.origin}/app/cuotas`},{idempotencyKey:stripeKey('portal',user.id,customer.id,String(Math.floor(Date.now()/60_000)))});
    res.json({url:session.url});
  });

  async function process(type:string,providerId:string) {
    const client=getStripe();
    if(type.startsWith('checkout.session.')) {
      const session=await client.checkout.sessions.retrieve(providerId,{expand:['payment_intent.latest_charge']});
      if(session.mode!=='payment') return;
      await store.mutate(state=>{
        const route=identity(state,session.metadata,objectId(session.customer));
        if(!route||!session.currency||session.amount_total==null) return;
        const intent=typeof session.payment_intent==='object'?session.payment_intent:null;
        const charge=typeof intent?.latest_charge==='object'?intent.latest_charge:null;
        const paid=session.payment_status==='paid';
        const refunded=charge?.amount_refunded??0;
        const status=paid?(refunded>=session.amount_total&&refunded>0?'refunded':refunded>0?'partially_refunded':'paid'):type.endsWith('failed')?'failed':'pending';
        savePayment(state,{...route,id:session.id,amount:Math.max(0,session.amount_total-refunded),currency:session.currency.toUpperCase(),at:date(session.created),status,receipt:receipt(charge?.receipt_url),providerIntent:objectId(session.payment_intent)});
        if(status==='paid') saveMembership(state,{...route,providerId:session.id,status:'active',renewal:date((charge?.created??session.created)+86_400)},true);
      });
    } else if(type.startsWith('invoice.')) {
      const invoice=await client.invoices.retrieve(providerId);
      const subscriptionId=objectId(invoice.parent?.subscription_details?.subscription);
      if(!subscriptionId) return;
      const subscription=await client.subscriptions.retrieve(subscriptionId);
      const invoicePayment=invoice.status==='paid'?(await client.invoicePayments.list({invoice:invoice.id,limit:10})).data.find(item=>item.status==='paid'):undefined;
      const providerIntent=objectId(invoicePayment?.payment.payment_intent);
      const intent=providerIntent?await client.paymentIntents.retrieve(providerIntent,{expand:['latest_charge']}):null;
      const charge=typeof intent?.latest_charge==='object'?intent.latest_charge:null;
      await store.mutate(state=>{
        const route=identity(state,subscription.metadata,objectId(invoice.customer));
        if(!route) return;
        const status=invoice.status??'draft';
        const entry={...route,id:invoice.id,amount:invoice.amount_due,paid:invoice.amount_paid,currency:invoice.currency.toUpperCase(),status,at:date(invoice.created),receipt:receipt(invoice.hosted_invoice_url)};
        const prior=state.invoices.find(item=>item.id===entry.id);
        if(prior) Object.assign(prior,entry);
        else state.invoices.push(entry);
        if(status==='paid') {
          const refunded=charge?.amount_refunded??0;
          const paymentStatus=refunded>=entry.paid&&refunded>0?'refunded':refunded>0?'partially_refunded':'paid';
          if(entry.paid>0) savePayment(state,{...entry,status:paymentStatus,amount:Math.max(0,entry.paid-refunded),providerIntent});
          saveMembership(state,{...route,status:subscription.status,providerId:subscription.id,renewal:subscription.items.data[0]?.current_period_end?date(subscription.items.data[0].current_period_end):null},true);
        } else if(type==='invoice.payment_failed'&&status==='open') {
          notify(state,route.userId,`unpaid:${invoice.id}`,'Pago pendiente','Consulta tu cuota desde el portal de pagos.');
          saveMembership(state,{...route,status:subscription.status,providerId:subscription.id,renewal:null},false);
        }
      });
    } else if(type.startsWith('customer.subscription.')) {
      const subscription=await client.subscriptions.retrieve(providerId);
      await store.mutate(state=>{
        const route=identity(state,subscription.metadata,objectId(subscription.customer));
        if(route) saveMembership(state,{...route,status:subscription.status,providerId:subscription.id,renewal:subscription.items.data[0]?.current_period_end?date(subscription.items.data[0].current_period_end):null},false);
      });
    } else {
      const dispute=type.startsWith('charge.dispute.')?await client.disputes.retrieve(providerId):null;
      const charge=await client.charges.retrieve(dispute?objectId(dispute.charge)??'':providerId);
      const providerIntent=objectId(charge.payment_intent);
      if(!providerIntent) return;
      await store.mutate(state=>{
        const payment=state.payments.find(entry=>entry.providerIntent===providerIntent);
        if(!payment) throw new Error('WAIT_FOR_PAYMENT');
        payment.amount=Math.max(0,charge.amount_captured-charge.amount_refunded);
        payment.status=dispute&&dispute.status!=='won'?'disputed':charge.refunded?'refunded':charge.amount_refunded?'partially_refunded':'paid';
        const member=state.memberships.find(entry=>entry.providerId===payment.id);
        if(member&&['refunded','disputed'].includes(payment.status)) member.status=payment.status;
      });
    }
  }
  return {router,webhook,process};
}
