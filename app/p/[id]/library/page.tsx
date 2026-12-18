import { notFound, redirect } from 'next/navigation';
import Stripe from 'stripe';
import { Footer, Header } from '@/components/Chrome';
import LibraryScreen from '@/components/LibraryScreen';
import { getEntitlements, getProject, grantEntitlement } from '@/lib/store';
import { publicProject } from '@/lib/gate';
import { env, hasStripe } from '@/lib/config';
import { isSku } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

export default async function LibraryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { id } = await params;
  const { session_id } = await searchParams;
  const p = await getProject(id);
  if (!p?.story) notFound();

  // Returning from Stripe: confirm the payment directly so the customer never
  // waits on the webhook. (The webhook records the same order idempotently.)
  if (session_id && hasStripe()) {
    try {
      const s = await new Stripe(env.stripeKey).checkout.sessions.retrieve(session_id);
      if (s.payment_status === 'paid' && s.metadata?.project_id === id && isSku(s.metadata?.sku)) {
        await grantEntitlement(id, s.metadata.sku, s.id, s.customer_details?.email);
      }
    } catch {
      /* fall through to the entitlement check */
    }
  }

  const ent = await getEntitlements(id);
  if (!ent.doc && !ent.video) redirect(`/p/${id}#pricing`);

  return (
    <>
      <Header step={4} projectId={id} reached={4} unlocked />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
        <LibraryScreen p={publicProject(p, ent)} paymentsLive={hasStripe() || !env.allowDemoUnlock} />
      </main>
      <Footer />
    </>
  );
}
