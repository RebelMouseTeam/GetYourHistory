import Stripe from 'stripe';
import { env } from '@/lib/config';
import { isSku } from '@/lib/pricing';
import { grantEntitlement } from '@/lib/store';

export async function POST(req: Request) {
  if (!env.stripeKey || !env.stripeWebhookSecret) return new Response('Stripe not configured', { status: 503 });
  const stripe = new Stripe(env.stripeKey);
  const sig = req.headers.get('stripe-signature') || '';
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), sig, env.stripeWebhookSecret);
  } catch (e: any) {
    return new Response(`Bad signature: ${e.message}`, { status: 400 });
  }
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const s = event.data.object as Stripe.Checkout.Session;
    const sku = s.metadata?.sku;
    const projectId = s.metadata?.project_id;
    if (s.payment_status === 'paid' && projectId && isSku(sku)) {
      await grantEntitlement(projectId, sku, s.id, s.customer_details?.email);
    }
  }
  return new Response('ok');
}
