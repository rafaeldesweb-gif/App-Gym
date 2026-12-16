import { resolve } from 'node:path';

export function loadConfig(env=process.env) {
  const lanDevelopment = env.npm_lifecycle_event === 'dev:lan' || env.npm_lifecycle_event === 'dev:api:lan';
  const development = env.npm_lifecycle_event === 'dev:api' || lanDevelopment || env.NODE_ENV === 'development';
  const production = env.NODE_ENV === 'production';
  // APP_DEMO=1 is an explicit isolated deployment mode. It is allowed on
  // production hosts because it uses the local SQLite store instead of the
  // configured MySQL/Supabase services; without the flag production remains real.
  const demo = env.APP_DEMO === '1' || (development && env.APP_DEMO !== '0');
  const port = Number(env.PORT ?? '3000');
  const supabaseSecret = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT inválido');
  const appOrigin = new URL(env.APP_ORIGIN ?? `http://127.0.0.1:${port}`);
  const stripeSecret = env.STRIPE_SECRET_KEY || undefined;
  if (appOrigin.pathname !== '/' || appOrigin.search || appOrigin.hash || appOrigin.username || appOrigin.password) throw new Error('APP_ORIGIN debe ser un origen');
  if (!demo && (!env.MYSQL_URL || !env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !supabaseSecret)) {
    throw new Error('Configura MySQL y Supabase o usa APP_DEMO=1 para la demostración local');
  }
  if (!demo&&(!env.MEDIA_SIGNING_KEY||env.MEDIA_SIGNING_KEY.length<43)) throw new Error('MEDIA_SIGNING_KEY requiere al menos 43 caracteres aleatorios');
  if (!demo&&(!env.ACCESS_QR_SIGNING_KEY||env.ACCESS_QR_SIGNING_KEY.length<43)) throw new Error('ACCESS_QR_SIGNING_KEY requiere al menos 43 caracteres aleatorios');
  if (production && appOrigin.protocol !== 'https:') throw new Error('APP_ORIGIN debe usar HTTPS en producción');
  if (stripeSecret && !/^(sk|rk)_(test|live)_/.test(stripeSecret)) throw new Error('Clave Stripe inválida');
  if (stripeSecret?.includes('_live_') && (!production || env.STRIPE_ALLOW_LIVE !== '1')) throw new Error('Los cobros reales requieren habilitación explícita');
  if (Boolean(stripeSecret) !== Boolean(env.STRIPE_WEBHOOK_SECRET)) throw new Error('Configura juntas las credenciales Stripe y la firma de webhook');
  if ((env.VAPID_PUBLIC_KEY || env.VAPID_PRIVATE_KEY) && (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT)) throw new Error('Configuración VAPID incompleta');
  return {
    port,demo,development,production, origin:appOrigin.origin,
    additionalOrigins:[...(development?['http://127.0.0.1:5173','http://localhost:5173']:[]),...(demo&&['127.0.0.1','localhost'].includes(appOrigin.hostname)?[`http://localhost:${port}`,`http://127.0.0.1:${port}`]:[])],
    host:env.HOST ?? (production || lanDevelopment ? '0.0.0.0' : '127.0.0.1'), lanDevelopment,
    secureCookie:appOrigin.protocol==='https:', indexPublic:production && env.INDEX_PUBLIC==='1',
    trustProxy:env.TRUST_PROXY==='1',
    mysqlUrl:env.MYSQL_URL || undefined, dataPath:env.DATA_PATH === ':memory:' ? ':memory:' : resolve(env.DATA_PATH || '.data/app-gym.sqlite'),
    mediaSigningKey:env.MEDIA_SIGNING_KEY, accessQrSigningKey:env.ACCESS_QR_SIGNING_KEY || 'demo-only-access-qr-signing-key-change-me', mediaPath:resolve(env.MEDIA_PATH || '.data/media'),
    supabaseUrl:env.SUPABASE_URL, supabasePublicKey:env.SUPABASE_PUBLISHABLE_KEY, supabaseSecret,
    supabaseJwksUrl:env.SUPABASE_JWKS_URL || undefined,
    stripeSecret, stripeWebhookSecret:env.STRIPE_WEBHOOK_SECRET,
    vapidPublic:env.VAPID_PUBLIC_KEY, vapidPrivate:env.VAPID_PRIVATE_KEY, vapidSubject:env.VAPID_SUBJECT,
    ffmpeg:env.FFMPEG_PATH, ffprobe:env.FFPROBE_PATH,
    emailKey:env.RESEND_API_KEY, emailFrom:env.MAIL_FROM, foodApiKey:env.USDA_API_KEY,
  };
}
export type Config = ReturnType<typeof loadConfig>;
