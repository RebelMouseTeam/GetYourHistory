import { NextResponse } from 'next/server';
import { mergeInto } from '@/lib/merge';
import { getConversation, saveConversation } from '@/lib/store';
import { confirmedPeople } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

/** Two entries are the same person: { conversationId, keep: {name, years?}, drop: {name, years?} }. Only this family is changed. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const conv = b.conversationId ? await getConversation(String(b.conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  const ref = (t: any) => ({ name: String(t?.name || ''), years: t?.years == null ? undefined : String(t.years) });
  if (!mergeInto(conv, ref(b.keep), ref(b.drop))) return NextResponse.json({ error: 'Pick two different people in this tree.' }, { status: 400 });
  conv.updated_at = new Date().toISOString();
  await saveConversation(conv);
  return NextResponse.json({ ok: true, people: confirmedPeople(conv.messages).length });
}
