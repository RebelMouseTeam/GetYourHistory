import { NextResponse } from 'next/server';
import { interpretNote } from '@/lib/interpret';
import { getConversation } from '@/lib/store';
import { confirmedPeople } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

export const maxDuration = 30;

/** Reads a correction written in the family's own words: { conversationId, person: {name, relation}, note } → { facts }. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const conv = b.conversationId ? await getConversation(String(b.conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  const person = { name: String(b.person?.name || '').slice(0, 120), relation: b.person?.relation ? String(b.person.relation).slice(0, 160) : undefined };
  if (!person.name) return NextResponse.json({ facts: {} });
  const facts = await interpretNote(String(b.note || ''), person, confirmedPeople(conv.messages));
  return NextResponse.json({ facts });
}
