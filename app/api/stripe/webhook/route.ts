import Stripe from 'stripe';
import { env } from '@/lib/config';
import { grantFamily, recordPackOrder } from '@/lib/store';
import type { ProductId } from '@/lib/products';

export async function POST(req: Request) {
  if (!env.stripeKey || !env.stripeWebhookSecret) return new Response('Stripe not configured', { status: 503 });
  const stripe = new Stripe(env.stripeKey);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), req.headers.get('stripe-signature') || '', env.stripeWebhookSecret);
  } catch (e: any) {
    return new Response(`Bad signature: ${e.message}`, { status: 400 });
  }
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const s = event.data.object as Stripe.Checkout.Session;
    if (s.payment_status === 'paid' && s.metadata?.kind === 'family' && s.metadata.visitor_id && s.metadata.conversation_id) {
      await grantFamily(s.id, s.metadata.conversation_id, s.metadata.visitor_id, s.metadata.product as ProductId, s.metadata.item || undefined, s.customer_details?.email);
    }
    if (s.payment_status === 'paid' && s.metadata?.kind === 'question_pack' && s.metadata.visitor_id) {
      await recordPackOrder(s.id, s.metadata.visitor_id, Number(s.metadata.questions || 10), s.customer_details?.email);
    }
  }
  return new Response('ok');
}
