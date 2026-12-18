import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';
import { env, hasClaude, hasStripe, hasSupabase } from '@/lib/config';

export const dynamic = 'force-dynamic';

// Reports whether each integration is configured and actually reachable.
// Never returns key values — only ok / missing / an error message.
async function check(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return 'ok';
  } catch (e: any) {
    return `error: ${String(e?.message || e).slice(0, 160)}`;
  }
}

export async function GET() {
  const anthropic = !hasClaude()
    ? 'missing ANTHROPIC_API_KEY'
    : await check(() => new Anthropic({ apiKey: env.anthropicKey }).models.list({ limit: 1 }));

  const supabase = !env.supabaseUrl
    ? 'missing SUPABASE_URL'
    : !env.supabaseKey
      ? 'missing SUPABASE_SECRET_KEY'
      : env.supabaseKey.startsWith('sb_publishable_')
        ? 'wrong key: SUPABASE_SECRET_KEY holds the publishable key — use the secret key (sb_secret_…)'
        : await check(async () => {
          const sb = createClient(env.supabaseUrl, env.supabaseKey, { auth: { persistSession: false } });
          const { error } = await sb.from('projects').select('id').limit(1);
          if (error) throw new Error(`${error.code || ''} ${error.message || 'request refused'}`.trim());
        });

  const stripe = !hasStripe()
    ? `not configured (checkout shows the $0 demo unlock: ${env.allowDemoUnlock ? 'on' : 'off'})`
    : await check(() => new Stripe(env.stripeKey).prices.retrieve(env.priceBundle));

  const mode = hasClaude() && hasSupabase() ? 'live research' : 'demo mode';
  return NextResponse.json({ mode, anthropic, supabase, stripe, model: env.researchModel });
}
