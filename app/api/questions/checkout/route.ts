import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { env, hasStripe, siteUrlFrom } from '@/lib/config';
import { getOrCreateVisitor } from '@/lib/store';
import { visitorId } from '@/lib/visitor';
import { PACK_SIZE } from '@/lib/types';

export async function POST(req: Request) {
  if (!hasStripe()) return NextResponse.json({ error: 'Payments are not set up yet.' }, { status: 503 });
  const vid = await visitorId();
  await getOrCreateVisitor(vid);
  const { conversationId } = await req.json().catch(() => ({}));
  const back = `${siteUrlFrom(req)}/${conversationId ? `?c=${encodeURIComponent(String(conversationId))}&` : '?'}`;
  const session = await new Stripe(env.stripeKey).checkout.sessions.create({
    mode: 'payment',
    line_items: [{ price: env.pricePack10, quantity: 1 }],
    metadata: { kind: 'question_pack', visitor_id: vid, questions: String(PACK_SIZE) },
    allow_promotion_codes: true,
    success_url: `${back}session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: back.replace(/[?&]$/, ''),
  });
  return NextResponse.json({ url: session.url });
}
