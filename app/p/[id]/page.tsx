import { notFound } from 'next/navigation';
import { Footer, Header } from '@/components/Chrome';
import PreviewScreen from '@/components/PreviewScreen';
import { getEntitlements, getProject } from '@/lib/store';
import { publicProject } from '@/lib/gate';
import { env, hasStripe } from '@/lib/config';

export const dynamic = 'force-dynamic';

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProject(id);
  if (!p) notFound();
  const ent = await getEntitlements(id);
  const unlocked = ent.doc || ent.video;
  return (
    <>
      <Header step={3} projectId={id} reached={3} unlocked={unlocked} />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
        <PreviewScreen initial={publicProject(p, ent)} paymentsLive={hasStripe() || !env.allowDemoUnlock} />
      </main>
      <Footer />
    </>
  );
}
