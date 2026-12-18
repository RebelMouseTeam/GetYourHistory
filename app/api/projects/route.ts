import { NextResponse } from 'next/server';
import { createProject } from '@/lib/store';
import { hasClaude } from '@/lib/config';
import type { Branch, IntakeInput } from '@/lib/types';

const clean = (b: any): Branch | null => {
  if (!b || typeof b.name !== 'string' || !b.name.trim()) return null;
  return {
    name: b.name.trim().slice(0, 120),
    place: String(b.place || '').trim().slice(0, 160),
    era: b.era ? String(b.era).slice(0, 40) : undefined,
  };
};

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const primary = clean(body.primary);
  if (!primary || !primary.place) {
    return NextResponse.json({ error: 'Please enter a name and a place they lived.' }, { status: 400 });
  }
  const input: IntakeInput = { primary, second: clean(body.second) };
  const p = await createProject(input, !hasClaude());
  return NextResponse.json({ id: p.id });
}
