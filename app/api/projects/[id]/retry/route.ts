import { NextResponse, after } from 'next/server';
import { getProject, updateProject } from '@/lib/store';
import { runResearch } from '@/lib/research';

export const maxDuration = 300;

// Restart a failed (or stalled > 15 min) research job with the same selections.
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const p = await getProject(id);
  if (!p) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const last = p.log?.length ? p.log[p.log.length - 1].t : 0;
  const stalled = p.status === 'researching' && Date.now() - last > 15 * 60 * 1000;
  if (p.status !== 'error' && !stalled) return NextResponse.json({ status: p.status }, { status: 409 });
  if (!p.selected?.length) {
    await updateProject(id, { status: 'matched', error: null });
    return NextResponse.json({ status: 'matched' });
  }
  await updateProject(id, { status: 'researching', progress: 5, log: [], error: null });
  after(() => runResearch(id));
  return NextResponse.json({ status: 'researching' }, { status: 202 });
}
