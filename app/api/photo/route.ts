import { NextResponse } from 'next/server';
import { markPhoto } from '@/lib/history';
import { getConversation, saveConversation } from '@/lib/store';
import { visitorId } from '@/lib/visitor';

/** The family's answer about a photo found for someone in their tree:
 *  { conversationId, name, url, ok } — yes keeps it as their portrait, no removes it from this family. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const conv = b.conversationId ? await getConversation(String(b.conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  const name = String(b.name || '');
  const url = String(b.url || '');
  if (!name || !/^https?:\/\//.test(url)) return NextResponse.json({ error: 'Missing photo.' }, { status: 400 });
  let changed = false;
  for (const m of conv.messages) {
    if (m.role !== 'assistant') continue;
    const next = markPhoto(m.content, name, url, b.ok === true);
    if (next !== m.content) (m.content = next), (changed = true);
  }
  if (changed) {
    conv.updated_at = new Date().toISOString();
    await saveConversation(conv);
  }
  return NextResponse.json({ ok: true, changed });
}
