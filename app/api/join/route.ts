import { NextResponse } from 'next/server';
import { addMember, getOrCreateVisitor, shareByCollabKey } from '@/lib/store';
import { visitorId } from '@/lib/visitor';

/** A relative opens a collaborate link: { key } → they can now see and edit that family's tree. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const { key } = await req.json().catch(() => ({}));
  const share = typeof key === 'string' ? await shareByCollabKey(key) : null;
  if (!share) return NextResponse.json({ error: 'This invitation link no longer works. Ask your relative for a new one.' }, { status: 404 });
  await getOrCreateVisitor(vid);
  if (share.visitor_id !== vid) await addMember(share.conversation_id, vid);
  return NextResponse.json({ conversationId: share.conversation_id, title: share.title || 'A family history' });
}
