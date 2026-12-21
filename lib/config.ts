// Central place for environment configuration. Every integration degrades to a
// working "demo mode" when its keys are missing, so the app runs locally with zero setup.

export const env = {
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  // Google Gemini (optional): adds a Gemini + Google Search model to the Beta panel's picker.
  geminiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_KEY || process.env.GOOGLE_GEMINI_API_KEY || '',
  supabaseUrl: process.env.SUPABASE_URL || '',
  // Public key (safe to expose): lets the browser send files straight to storage with a signed URL.
  supabasePublishable: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_GE8kKLMFV197gSDw0OntoQ_Dhh8qoSW',
  // New-style secret key (sb_secret_…); the legacy service_role JWT also works.
  supabaseKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  stripeKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  pricePack10: process.env.STRIPE_PRICE_PACK10 || '',
  // Share links and emails use the real domain in production.
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_ENV === 'production' ? 'https://www.pastworthy.com' : process.env.VERCEL_PROJECT_PRODUCTION_URL) || '').replace(/\/$/, ''),
  // Testing bypass: shows "Tester: add 10 free questions" once the free questions run out.
  // Set ALLOW_TEST_BYPASS=false in Vercel before launch.
  allowTestBypass: process.env.ALLOW_TEST_BYPASS !== 'false',
  // Beta tools: the code that unlocks "wipe the whole beta" (at least 6 characters). Unset = off.
  betaAdminCode: process.env.BETA_ADMIN_CODE || '',
};

export const hasClaude = () => Boolean(env.anthropicKey);
/** Real charges only when PAYMENTS_LIVE=true (and Stripe is set up); until then every purchase is a free demo. */
export const paymentsLive = () => process.env.PAYMENTS_LIVE === 'true' && Boolean(env.stripeKey);
export const hasGemini = () => Boolean(env.geminiKey);

export const hasSupabase = () => Boolean(env.supabaseUrl && env.supabaseKey);
export const hasStripe = () => Boolean(env.stripeKey && env.pricePack10);

export function siteUrlFrom(req: Request): string {
  if (env.siteUrl) return env.siteUrl.startsWith('http') ? env.siteUrl : `https://${env.siteUrl}`;
  const u = new URL(req.url);
  return `${u.protocol}//${u.host}`;
}
