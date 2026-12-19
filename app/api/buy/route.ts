import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { env, hasStripe, siteUrlFrom } from '@/lib/config';
import { PRODUCTS, type ProductId } from '@/lib/products';
import { getConversation, grantFamily } from '@/lib/store';
import { familyQuota } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

/**
 * Buy something for a family: { conversationId, product, item? }.
 * With Stripe set up → returns a Checkout URL. Without Stripe, while tester mode is on → granted free.
 */
export async function POST(req: Request) {
  const vid = await visitorId();
  const { conversationId, product, item } = await req.json().catch(() => ({}));
  const p = PRODUCTS[product as ProductId];
  if (!p) return NextResponse.json({ error: 'Unknown product.' }, { status: 400 });
  if (p.perPerson && !item) return NextResponse.json({ error: 'Which person?' }, { status: 400 });
  const conv = conversationId ? await getConversation(String(conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Start a family first.' }, { status: 400 });

  if (!hasStripe()) {
    if (!env.allowTestBypass) return NextResponse.json({ error: 'Payments are not set up yet.' }, { status: 503 });
    const c = await grantFamily(`test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, conv.id, vid, p.id, item, null);
    return NextResponse.json({ granted: true, tester: true, quota: familyQuota(c || conv) });
  }

  const back = `${siteUrlFrom(req)}/?c=${encodeURIComponent(conv.id)}&`;
  const session = await new Stripe(env.stripeKey).checkout.sessions.create({
    mode: 'payment',
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: p.cents, product_data: { name: p.perPerson ? `${p.name}: ${item}` : p.name } } }],
    metadata: { kind: 'family', visitor_id: vid, conversation_id: conv.id, product: p.id, item: item ? String(item).slice(0, 200) : '' },
    allow_promotion_codes: true,
    success_url: `${back}paid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${back.replace(/&$/, '')}`,
  });
  return NextResponse.json({ url: session.url });
}
