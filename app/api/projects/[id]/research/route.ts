import { NextResponse, after } from 'next/server';
import { getProject, updateProject } from '@/lib/store';
import { runResearch } from '@/lib/research';

// Research runs after the response is sent, inside the same function invocation.
// 300 s works on every Vercel plan (Pro can go to 800 s).
export const maxDuration = 300;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const p = await getProject(id);
  if (!p) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (p.status === 'researching' || p.status === 'ready') return NextResponse.json({ status: p.status }, { status: 202 });
  const body = await req.json().catch(() => ({}));
  const valid = new Set((p.matches?.candidates || []).map((c) => c.id));
  const selected: string[] = Array.isArray(body.selected) ? body.selected.filter((s: string) => valid.has(s)) : [];
  if (!selected.length) return NextResponse.json({ error: 'Select at least one family branch.' }, { status: 400 });
  await updateProject(id, { selected, status: 'researching', progress: 5, log: [], error: null });
  after(() => runResearch(id));
  return NextResponse.json({ status: 'researching' }, { status: 202 });
}
