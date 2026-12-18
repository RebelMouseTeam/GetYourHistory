import { NextResponse } from 'next/server';
import { getProject, updateProject } from '@/lib/store';
import { findMatches } from '@/lib/research';

export const maxDuration = 300;

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const p = await getProject(id);
  if (!p) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (p.matches) return NextResponse.json({ matches: p.matches });
  try {
    await updateProject(id, { status: 'matching' });
    const matches = await findMatches(p);
    await updateProject(id, { matches, status: 'matched' });
    return NextResponse.json({ matches });
  } catch (e: any) {
    await updateProject(id, { status: 'created', error: e?.message || 'Matching failed' });
    return NextResponse.json({ error: e?.message || 'Matching failed' }, { status: 502 });
  }
}
