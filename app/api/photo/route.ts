import { NextResponse } from 'next/server';
import { markPhoto, type PhotoVerdict } from '@/lib/history';
import { getConversation, saveConversation } from '@/lib/store';
import { visitorId } from '@/lib/visitor';

/** The family's answers about pictures found for people in their tree:
 *  { conversationId, items: [{ url, verdict: 'yes' | 'story' | 'no' }] }. All of them are saved in one write. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const conv = b.conversationId ? await getConversation(String(b.conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  const raw: any[] = Array.isArray(b.items) ? b.items : b.url ? [{ url: b.url, verdict: b.ok === true ? 'yes' : 'no' }] : [];
  const items = raw
    .map((x) => ({ url: String(x?.url || ''), verdict: (['yes', 'no', 'story'].includes(x?.verdict) ? x.verdict : 'no') as PhotoVerdict }))
    .filter((x) => /^https?:\/\//.test(x.url))
    .slice(0, 200);
  if (!items.length) return NextResponse.json({ error: 'Missing photo.' }, { status: 400 });
  let changed = false;
  for (const m of conv.messages) {
    if (m.role !== 'assistant') continue;
    let next = m.content;
    for (const it of items) next = markPhoto(next, it.url, it.verdict);
    if (next !== m.content) (m.content = next), (changed = true);
  }
  if (changed) {
    conv.updated_at = new Date().toISOString();
    await saveConversation(conv);
  }
  return NextResponse.json({ ok: true, changed });
}
