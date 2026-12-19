import { NextResponse } from 'next/server';
import { siteUrlFrom } from '@/lib/config';
import { familyData } from '@/lib/history';
import { owns } from '@/lib/products';
import { getConversation, getOrCreateShare } from '@/lib/store';
import { visitorId } from '@/lib/visitor';

/** The family's private share link: { conversationId } → { url, title }. Needs sharing unlocked. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const { conversationId } = await req.json().catch(() => ({}));
  const conv = conversationId ? await getConversation(String(conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Start a family first.' }, { status: 400 });
  if (!owns(conv.purchases, 'share')) return NextResponse.json({ error: 'share_locked' }, { status: 402 });
  const { profiles, people } = familyData(conv.messages);
  const counts = new Map<string, number>();
  for (const p of people) for (const w of p.name.split(/\s+/).slice(1)) if (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+$/.test(w)) counts.set(w, (counts.get(w) || 0) + 1);
  const surname = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const title = surname ? `The ${surname} Family` : conv.title || 'Our family history';
  const cover = profiles.flatMap((p) => p.media || []).find((m) => m.kind === 'portrait')?.url;
  const s = await getOrCreateShare(conv, title, cover);
  return NextResponse.json({ url: `${siteUrlFrom(req)}/h/${s.id}`, title });
}
