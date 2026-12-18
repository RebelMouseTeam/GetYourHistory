import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { env, hasStripe } from '@/lib/config';
import { getOrCreateVisitor, recordPackOrder } from '@/lib/store';
import { visitorId } from '@/lib/visitor';
import { quotaOf } from '@/lib/types';

// Called when the customer returns from Stripe, so credit appears instantly
// (the webhook records the same order idempotently).
export async function POST(req: Request) {
  const { sessionId } = await req.json().catch(() => ({}));
  const vid = await visitorId();
  if (hasStripe() && sessionId) {
    try {
      const s = await new Stripe(env.stripeKey).checkout.sessions.retrieve(String(sessionId));
      if (s.payment_status === 'paid' && s.metadata?.kind === 'question_pack' && s.metadata.visitor_id === vid) {
        await recordPackOrder(s.id, vid, Number(s.metadata.questions || 10), s.customer_details?.email);
      }
    } catch {
      /* ignore: webhook will credit */
    }
  }
  return NextResponse.json({ quota: quotaOf(await getOrCreateVisitor(vid)) });
}
