import { notFound } from 'next/navigation';
import { Footer, Header } from '@/components/Chrome';
import ConfirmScreen from '@/components/ConfirmScreen';
import { getEntitlements, getProject } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function ConfirmPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProject(id);
  if (!p) notFound();
  const ent = await getEntitlements(id);
  const names = [p.input.primary.name, p.input.second?.name].filter(Boolean).join(' & ');
  const reached = p.story ? 3 : 2;
  return (
    <>
      <Header step={2} projectId={id} reached={reached} unlocked={ent.doc || ent.video} />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
        <ConfirmScreen id={id} initial={p.matches} names={names} />
      </main>
      <Footer />
    </>
  );
}
