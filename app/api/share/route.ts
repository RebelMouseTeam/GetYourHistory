import { NextResponse } from 'next/server';
import { siteUrlFrom } from '@/lib/config';
import { familyData } from '@/lib/history';
import { owns } from '@/lib/products';
import { collabKey, countMembers, getConversation, getOrCreateShare, setShareLiving } from '@/lib/store';
import { isLiving } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

/** The family's private share link: { conversationId } → { url, title }. Needs sharing unlocked. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const { conversationId, includeLiving, resetCollab } = await req.json().catch(() => ({}));
  const conv = conversationId ? await getConversation(String(conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Start a family first.' }, { status: 400 });
  if (!owns(conv.purchases, 'share')) return NextResponse.json({ error: 'share_locked' }, { status: 402 });
  const { profiles, people } = familyData(conv.messages);
  const counts = new Map<string, number>();
  for (const p of people) for (const w of p.name.split(/\s+/).slice(1)) if (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+$/.test(w)) counts.set(w, (counts.get(w) || 0) + 1);
  const surname = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const title = surname ? `The ${surname} Family` : conv.title || 'Our family history';
  // The cover never shows a living person.
  const livingNames = new Set(people.filter((p) => isLiving(p)).map((p) => p.name.toLowerCase()));
  const cover = profiles.filter((p) => !livingNames.has(p.name.toLowerCase())).flatMap((p) => p.media || []).find((m) => m.kind === 'portrait')?.url;
  const s = await getOrCreateShare(conv, title, cover);
  if (typeof includeLiving === 'boolean' && includeLiving !== !!s.include_living) {
    await setShareLiving(s.id, includeLiving);
    s.include_living = includeLiving;
  }
  // Only the person who started the tree can hand out (or reset) the link that lets relatives edit it.
  const owner = conv.visitor_id === vid;
  const key = owner ? await collabKey(s, resetCollab === true) : null;
  return NextResponse.json({ url: `${siteUrlFrom(req)}/h/${s.id}`, owner, collabUrl: key ? `${siteUrlFrom(req)}/?join=${key}` : null, collaborators: await countMembers(conv.id), title, includeLiving: !!s.include_living, living: livingNames.size });
}
