import { NextResponse } from 'next/server';
import { getPerson, saveMedia } from '@/lib/archive';
import type { Profile } from '@/lib/blocks';
import { findImages, yearIn } from '@/lib/images';
import { getConversation, saveConversation } from '@/lib/store';
import { confirmedPeople, isLiving, samePerson } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

export const maxDuration = 60;
const BLOCK = /```profiles\n([\s\S]*?)\n```/g;

/** Looks for pictures for people in a family who have none yet: { conversationId }.
 *  Works through a few people per call; the page calls again while `left` is above zero. Uses no searches. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const conv = b.conversationId ? await getConversation(String(b.conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  const tree = confirmedPeople(conv.messages);
  // The latest saved profile of each person in the tree.
  const latest = new Map<string, Profile>();
  for (const m of conv.messages) {
    if (m.role !== 'assistant') continue;
    for (const x of m.content.matchAll(BLOCK)) {
      try {
        for (const p of JSON.parse(x[1]) as Profile[]) latest.set(p.name.toLowerCase(), p);
      } catch {}
    }
  }
  const todo = [...latest.values()].filter((p) => !p.mediaTried && !(p.media || []).length && tree.some((t) => samePerson(t, p)));
  const batch = todo.slice(0, 4);
  const found = new Map<string, NonNullable<Profile['media']>>();
  await Promise.all(
    batch.map(async (p) => {
      const person = tree.find((t) => samePerson(t, p))!;
      const arch = p.pid ? await getPerson(p.pid).catch(() => null) : null;
      const living = isLiving({ ...person, years: person.years || p.years });
      const media = await findImages({
        names: [person.name, p.name, ...(person.aka || [])],
        year: yearIn(person.years || p.years),
        places: [arch?.birth_place, person.birth_place, arch?.death_place],
        // No hunting for photographs of living people on other sites: only period pictures of their places.
        sources: living ? [] : [...(p.sources || []), ...p.stories.map((s) => s.source || '')],
      }).catch(() => []);
      found.set(p.name.toLowerCase(), media);
      if (media.length && p.pid) await saveMedia(p.pid, media).catch(() => {});
    }),
  );
  if (batch.length) {
    // Re-read: the family may have answered something while we were looking.
    const fresh = (await getConversation(conv.id, vid)) || conv;
    const placed = new Set<string>(); // each person's pictures are written once, into their most recent profile
    for (const m of [...fresh.messages].reverse()) {
      if (m.role !== 'assistant') continue;
      m.content = m.content.replace(BLOCK, (all, json) => {
        try {
          const list = JSON.parse(json) as Profile[];
          let hit = false;
          for (const p of list) {
            const key = p.name.toLowerCase();
            const got = found.get(key);
            if (!got) continue;
            p.mediaTried = true;
            if (!placed.has(key) && !(p.media || []).length && got.length) p.media = got;
            placed.add(key);
            hit = true;
          }
          return hit ? '```profiles\n' + JSON.stringify(list) + '\n```' : all;
        } catch {
          return all;
        }
      });
    }
    fresh.updated_at = new Date().toISOString();
    await saveConversation(fresh);
  }
  return NextResponse.json({ ok: true, done: batch.length, left: Math.max(0, todo.length - batch.length), found: [...found.values()].reduce((n, l) => n + l.length, 0) });
}
