import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { env, hasStripe } from '@/lib/config';
import { type ProductId } from '@/lib/products';
import { getConversation, grantFamily } from '@/lib/store';
import { familyQuota } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

/** Back from Stripe: credit the purchase straight away (the webhook records the same order idempotently). */
export async function POST(req: Request) {
  const vid = await visitorId();
  const { sessionId } = await req.json().catch(() => ({}));
  let convId: string | undefined;
  if (hasStripe() && sessionId) {
    try {
      const s = await new Stripe(env.stripeKey).checkout.sessions.retrieve(String(sessionId));
      convId = s.metadata?.conversation_id;
      if (s.payment_status === 'paid' && s.metadata?.kind === 'family' && s.metadata.visitor_id === vid && convId) {
        await grantFamily(s.id, convId, vid, s.metadata.product as ProductId, s.metadata.item || undefined, s.customer_details?.email);
      }
    } catch (e) {
      console.error('buy confirm', e);
    }
  }
  const conv = convId ? await getConversation(convId, vid) : null;
  return NextResponse.json({ quota: familyQuota(conv), conversationId: convId || null });
}
