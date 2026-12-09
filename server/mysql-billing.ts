import type {PoolConnection,RowDataPacket} from 'mysql2/promise';
import type {State} from './model.ts';

const plansChanged=(before:State,after:State)=>after.plans.filter(item=>!before.plans.some(prior=>prior.id===item.id&&JSON.stringify(prior)===JSON.stringify(item)));
const difference=<T>(before:T[],after:T[],key:(item:T)=>string)=>{
  const prior=new Map(before.map(item=>[key(item),JSON.stringify(item)]));
  return after.filter(item=>prior.get(key(item))!==JSON.stringify(item));
};
const identity=(item:{id:string})=>item.id;
const mysqlDate=(value?:string|null)=>value?new Date(value):null;
const membershipStates:Record<string,string>={canceled:'cancelled',incomplete:'pending',incomplete_expired:'expired'};

export function billingChanges(before:State,after:State) {
  return {
    plans:plansChanged(before,after),customers:difference(before.stripeCustomers,after.stripeCustomers,identity),
    memberships:difference(before.memberships,after.memberships,item=>`${item.userId}:${item.siteId}`),
    invoices:difference(before.invoices,after.invoices,identity),payments:difference(before.payments,after.payments,identity),
    events:Object.entries(after.stripeEvents).filter(([id,event])=>JSON.stringify(before.stripeEvents[id])!==JSON.stringify(event)),
  };
}

export async function projectBilling(connection:PoolConnection,gymId:string,siteId:(id:string)=>string,items:ReturnType<typeof billingChanges>) {
  for(const plan of items.plans) {
    const values=[siteId(plan.siteId),plan.name,plan.amount,plan.currency,plan.interval==='once'?'one_time':plan.interval,plan.stripePrice??null,plan.published,mysqlDate(plan.validFrom),mysqlDate(plan.validUntil)];
    await connection.execute(
      `INSERT INTO membership_plans (gym_id, app_plan_id, billing_site_id, name, price_minor, currency, billing_interval, stripe_price_id, is_active, valid_from, valid_until)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE billing_site_id=?, name=?, price_minor=?, currency=?, billing_interval=?, stripe_price_id=?, is_active=?, valid_from=?, valid_until=?`,
      [gymId,plan.id,...values,...values],
    );
  }
  for(const customer of items.customers) {
    await connection.execute(
      'INSERT INTO stripe_customers (gym_id, user_id, stripe_customer_id) VALUES (?,?,?) ON DUPLICATE KEY UPDATE stripe_customer_id=?',
      [gymId,customer.userId,customer.id,customer.id],
    );
  }
  for(const member of items.memberships) {
    if(!member.providerId) continue;
    const [plans]=await connection.execute<(RowDataPacket&{id:string})[]>('SELECT CAST(id AS CHAR) AS id FROM membership_plans WHERE gym_id=? AND app_plan_id=?',[gymId,member.planId]);
    if(!plans.length) throw new Error('BILLING_PLAN_PROJECTION');
    const status=membershipStates[member.status]??member.status;
    const renewal=mysqlDate(member.renewal);
    await connection.execute(
      `INSERT INTO memberships (gym_id,billing_site_id,member_id,plan_id,stripe_subscription_id,app_provider_id,status,period_end)
       VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=?, period_end=?`,
      [gymId,siteId(member.siteId),member.userId,plans[0].id,member.providerId.startsWith('sub_')?member.providerId:null,member.providerId,status,renewal,status,renewal],
    );
  }
  for(const invoice of items.invoices) {
    await connection.execute(
      `INSERT INTO billing_invoices (gym_id,billing_site_id,member_id,stripe_invoice_id,status,amount_due_minor,amount_paid_minor,currency,issued_at)
       VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=?, amount_due_minor=?, amount_paid_minor=?`,
      [gymId,siteId(invoice.siteId),invoice.userId,invoice.id,invoice.status,invoice.amount,invoice.paid,invoice.currency,mysqlDate(invoice.at),invoice.status,invoice.amount,invoice.paid],
    );
  }
  for(const payment of items.payments) {
    const status=payment.status==='paid'?'succeeded':payment.status;
    const providerIntent=payment.providerIntent??null;
    const settled=['succeeded','refunded','partially_refunded','disputed'].includes(status)?mysqlDate(payment.at):null;
    await connection.execute(
      `INSERT INTO payments (gym_id,billing_site_id,member_id,provider,provider_payment_id,stripe_intent_id,status,amount_minor,currency,created_at,settled_at)
       VALUES (?,?,?,'stripe',?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE stripe_intent_id=?, status=?, amount_minor=?, settled_at=?`,
      [gymId,siteId(payment.siteId),payment.userId,payment.id,providerIntent,status,payment.amount,payment.currency,mysqlDate(payment.at),settled,providerIntent,status,payment.amount,settled],
    );
  }
  for(const [id,event] of items.events) {
    await connection.execute(
      `INSERT INTO stripe_events (provider_event_id,event_type,provider_created_at,received_at,processed_at)
       VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE processed_at=?`,
      [id,event.type,mysqlDate(event.created??event.at),mysqlDate(event.at),mysqlDate(event.processed),mysqlDate(event.processed)],
    );
  }
}
