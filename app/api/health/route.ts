import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';
import { env, hasClaude, hasGemini, hasStripe, hasSupabase } from '@/lib/config';
import { geminiModelCheck } from '@/lib/gemini';
import { TIERS } from '@/lib/models';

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
          const { error } = await sb.from('visitors').select('id').limit(1);
          if (error) throw new Error(`${error.code || ''} ${error.message || 'request refused'}`.trim());
        });

  const stripe = !hasStripe()
    ? `not configured (tester bypass: ${env.allowTestBypass ? 'on' : 'off'})`
    : await check(() => new Stripe(env.stripeKey).prices.retrieve(env.pricePack10));

  const models: Record<string, string> = {};
  if (hasClaude()) {
    const c = new Anthropic({ apiKey: env.anthropicKey });
    for (const t of Object.values(TIERS)) if (t.provider === 'anthropic') models[`${t.tier} (${t.model})`] = await check(() => c.models.retrieve(t.model));
  }
  for (const g of [TIERS.gemini, TIERS.gemini_search]) models[`${g.tier} (${g.model})`] = hasGemini() ? await check(() => geminiModelCheck(g.model)) : 'missing GEMINI_API_KEY';

  const mode = hasClaude() && hasSupabase() ? 'live research' : 'demo mode';
  let archive = 'local files (dev)';
  if (env.supabaseUrl && env.supabaseKey && !env.supabaseKey.startsWith('sb_publishable_')) {
    const sb = createClient(env.supabaseUrl, env.supabaseKey, { auth: { persistSession: false } });
    const { count, error } = await sb.from('people').select('*', { count: 'exact', head: true });
    archive = error ? (/does not exist|schema cache/i.test(error.message) ? 'not installed yet' : `error: ${error.message}`) : `ok (${count ?? 0} people)`;
  }
  return NextResponse.json({ mode, anthropic, supabase, archive, stripe, models });
}
