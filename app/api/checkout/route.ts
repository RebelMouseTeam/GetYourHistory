import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { env, hasStripe, siteUrlFrom } from '@/lib/config';
import { isSku, TIERS } from '@/lib/pricing';
import { getProject } from '@/lib/store';

export async function POST(req: Request) {
  const { projectId, sku } = await req.json().catch(() => ({}));
  if (!isSku(sku)) return NextResponse.json({ error: 'Unknown edition' }, { status: 400 });
  const p = await getProject(String(projectId || ''));
  if (!p?.story) return NextResponse.json({ error: 'Story not ready yet' }, { status: 400 });

  if (!hasStripe()) {
    if (env.allowDemoUnlock) return NextResponse.json({ demo: true });
    return NextResponse.json({ error: 'Payments are not configured' }, { status: 503 });
  }

  const stripe = new Stripe(env.stripeKey);
  const price = { DOC: env.priceDoc, BUNDLE: env.priceBundle, VIDEO: env.priceVideo }[sku];
  const base = siteUrlFrom(req);
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{ price, quantity: 1 }],
    metadata: { project_id: p.id, sku },
    payment_intent_data: { metadata: { project_id: p.id, sku } },
    customer_creation: 'always',
    allow_promotion_codes: true,
    success_url: `${base}/p/${p.id}/library?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/p/${p.id}#pricing`,
    custom_text: { submit: { message: `${TIERS[sku].name} for ${p.story.familyTitle}` } },
  });
  return NextResponse.json({ url: session.url });
}
