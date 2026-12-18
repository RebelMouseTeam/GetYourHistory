import { NextResponse } from 'next/server';
import { getEntitlements, getProject } from '@/lib/store';
import { publicProject } from '@/lib/gate';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const p = await getProject(id);
  if (!p) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const ent = await getEntitlements(id);
  return NextResponse.json(publicProject(p, ent));
}
