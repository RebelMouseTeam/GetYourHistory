import { NextResponse } from 'next/server';
import { filmIdeas } from '@/lib/films';
import { familyData } from '@/lib/history';
import { getConversation, videoRequests } from '@/lib/store';
import { visitorId } from '@/lib/visitor';

export const dynamic = 'force-dynamic';

/** The films this family's history can become, and the ones already asked for. ?c=<family> */
export async function GET(req: Request) {
  const vid = await visitorId();
  const conv = await getConversation(new URL(req.url).searchParams.get('c') || '', vid);
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  const { profiles, people } = familyData(conv.messages);
  const n = new Map<string, number>();
  for (const p of people) for (const w of p.name.split(/\s+/).slice(1)) if (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+$/.test(w)) n.set(w, (n.get(w) || 0) + 1);
  const surname = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const asked = await videoRequests(conv.id).catch(() => []);
  return NextResponse.json({ id: conv.id, title: surname ? `The ${surname} Family` : conv.title || 'Your family', films: filmIdeas(profiles), filmsAsked: asked.filter((r) => r.status !== 'failed').map((r) => ({ what: r.person || 'family', at: r.created_at })) });
}
