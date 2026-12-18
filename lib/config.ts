// Central place for environment configuration. Every integration degrades to a
// working "demo mode" when its keys are missing, so the app runs end to end
// locally with zero setup.

export const env = {
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  researchModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  matchModel: process.env.ANTHROPIC_MATCH_MODEL || process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  supabaseUrl: process.env.SUPABASE_URL || '',
  // New-style secret key (sb_secret_…); the legacy service_role JWT also works.
  supabaseKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  stripeKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  priceDoc: process.env.STRIPE_PRICE_DOC || '',
  priceBundle: process.env.STRIPE_PRICE_BUNDLE || '',
  priceVideo: process.env.STRIPE_PRICE_VIDEO || '',
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || '').replace(/\/$/, ''),
  // When true (and Stripe is not configured) the checkout shows the $0 team demo unlock.
  allowDemoUnlock: process.env.ALLOW_DEMO_UNLOCK !== 'false',
};

export const hasClaude = () => Boolean(env.anthropicKey);
export const hasSupabase = () => Boolean(env.supabaseUrl && env.supabaseKey);
export const hasStripe = () => Boolean(env.stripeKey && env.priceDoc && env.priceBundle && env.priceVideo);

export function siteUrlFrom(req: Request): string {
  if (env.siteUrl) return env.siteUrl.startsWith('http') ? env.siteUrl : `https://${env.siteUrl}`;
  const u = new URL(req.url);
  return `${u.protocol}//${u.host}`;
}
