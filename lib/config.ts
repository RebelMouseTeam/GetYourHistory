// Central place for environment configuration. Every integration degrades to a
// working "demo mode" when its keys are missing, so the app runs locally with zero setup.

export const env = {
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  supabaseUrl: process.env.SUPABASE_URL || '',
  // New-style secret key (sb_secret_…); the legacy service_role JWT also works.
  supabaseKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  stripeKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  pricePack10: process.env.STRIPE_PRICE_PACK10 || '',
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || '').replace(/\/$/, ''),
  // Testing bypass: shows "Tester: add 10 free questions" once the free questions run out.
  // Set ALLOW_TEST_BYPASS=false in Vercel before launch.
  allowTestBypass: process.env.ALLOW_TEST_BYPASS !== 'false',
};

export const hasClaude = () => Boolean(env.anthropicKey);
export const hasSupabase = () => Boolean(env.supabaseUrl && env.supabaseKey);
export const hasStripe = () => Boolean(env.stripeKey && env.pricePack10);

export function siteUrlFrom(req: Request): string {
  if (env.siteUrl) return env.siteUrl.startsWith('http') ? env.siteUrl : `https://${env.siteUrl}`;
  const u = new URL(req.url);
  return `${u.protocol}//${u.host}`;
}
