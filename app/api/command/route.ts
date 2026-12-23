import { NextResponse } from 'next/server';
import { applyActions, planChange } from '@/lib/command';
import { getConversation, saveConversation } from '@/lib/store';
import { confirmedPeople } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

export const maxDuration = 30;

/** "Tell us what to change." { conversationId, text } → what we understood and exactly what it would change.
 *  { conversationId, actions, apply: true } → makes those changes (only after the family agreed). */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const conv = b.conversationId ? await getConversation(String(b.conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  if (b.apply) {
    const done = applyActions(conv, b.actions);
    if (done.removed || done.changed || done.pictures) {
      conv.updated_at = new Date().toISOString();
      await saveConversation(conv);
    }
    return NextResponse.json({ ok: true, ...done, people: confirmedPeople(conv.messages).length });
  }
  return NextResponse.json(await planChange(String(b.text || ''), conv));
}
