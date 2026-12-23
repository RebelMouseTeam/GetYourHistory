import { NextResponse } from 'next/server';
import { getPerson, saveMedia } from '@/lib/archive';
import type { Profile } from '@/lib/blocks';
import { commonsPictures, findImages, pagePictures, sortPicture, storyWikis, wikiPictures, yearIn } from '@/lib/images';
import { subjectOf } from '@/lib/subject';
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
  // Pictures found before we started looking at them: say what each one really shows (a few per call).
  const unseen: { url: string; kind: string; caption?: string; page?: string }[] = [];
  for (const m of conv.messages) {
    if (m.role !== 'assistant') continue;
    for (const x of m.content.matchAll(BLOCK)) {
      try {
        for (const p of JSON.parse(x[1]) as Profile[]) for (const md of p.media || []) if (!md.seen && !md.confirmed && md.kind === 'portrait' && !unseen.some((u) => u.url === md.url)) unseen.push(md);
      } catch {}
    }
  }
  const lookNow = unseen.slice(0, 6);
  const sortedNow = new Map<string, Awaited<ReturnType<typeof sortPicture>>>();
  const todo = [...latest.values()].filter((p) => (p.mediaMore || (!p.mediaTried && !(p.media || []).length)) && tree.some((t) => samePerson(t, p)));
  const batch = todo.slice(0, 8);
  const work = subjectOf(conv.messages).work || '';
  const wikis = storyWikis([...latest.values()].flatMap((p) => p.sources || []));
  const found = new Map<string, NonNullable<Profile['media']>>();
  await Promise.all([
    ...lookNow.map(async (md) => void sortedNow.set(md.url, await sortPicture(md))),
    ...batch.map(async (p) => {
      const person = tree.find((t) => samePerson(t, p))!;
      const arch = p.pid ? await getPerson(p.pid).catch(() => null) : null;
      const living = isLiving({ ...person, years: person.years || p.years });
      // A character from a story gets no pictures: stills, covers and fan art belong to their makers.
      const fictional = /^\s*fictional\b/i.test(person.details || '') || /\bfictional character\b/i.test(p.summary || '');
      // Places named in their stories ("in Dayton, Ohio") are worth a picture too, when the family asked for more.
      const storyPlaces = p.mediaMore ? [...new Set(p.stories.flatMap((st) => [...st.text.matchAll(/\b(?:in|at|near|from|to) ((?:[A-Z][a-zA-Z.'’-]+ ?){1,3}, (?:[A-Z][a-zA-Z.'’-]+ ?){1,2})/g)].map((x) => x[1].trim())))].slice(0, 3) : [];
      // Pictures already found for this person, by this family or any other, are kept with the person: no second search.
      const kept = (arch?.media || []).filter((m) => /^https:\/\//.test(m.url));
      const pages = [...(p.sources || []), ...p.stories.map((st) => st.source || '')];
      const media = kept.length && !p.mediaMore
        ? kept.slice(0, 12)
        : fictional
        ? // A character from a story: the lead picture of their wiki articles, pictures on the pages the research cited, and openly licensed artwork.
          (await Promise.all([wikiPictures(pages, person.name, wikis), pagePictures(pages, [person.name, p.name]), commonsPictures(`${person.name} ${work}`.trim(), person.name.split(/\s+/).filter((w, i, l) => i === 0 || i === l.length - 1), { kind: 'lifestyle', limit: 2, caption: (t) => `${person.name}: ${t.slice(0, 70)}` })]).catch(() => [[], [], []] as never[][])).flat().filter((m, i, l) => l.findIndex((x) => x.url === m.url) === i).slice(0, 6)
        : await findImages({
        more: !!p.mediaMore,
        have: p.media as never,
        names: [person.name, p.name, ...(person.aka || [])],
        year: yearIn(person.years || p.years),
        places: [arch?.birth_place, person.birth_place, arch?.death_place, ...storyPlaces],
        // No hunting for photographs of living people on other sites: only period pictures of their places.
        sources: living ? [] : [...(p.sources || []), ...p.stories.map((s) => s.source || '')],
      }).catch(() => []);
      found.set(p.name.toLowerCase(), media);
      if (media.length && p.pid && media !== kept) await saveMedia(p.pid, media).catch(() => {});
    }),
  ]);
  if (batch.length || lookNow.length) {
    // Re-read: the family may have answered something while we were looking.
    const fresh = (await getConversation(conv.id, vid)) || conv;
    const placed = new Set<string>(); // each person's pictures are written once, into their most recent profile
    // One picture belongs to one person: a picture already in the family (approved or waiting) is never offered again.
    const inUse = new Set<string>();
    for (const m of fresh.messages) if (m.role === 'assistant') for (const x of m.content.matchAll(/```profiles\n([\s\S]*?)\n```/g)) try { for (const p of JSON.parse(x[1]) as Profile[]) for (const md of p.media || []) inUse.add(md.url); } catch {}
    for (const [k, list] of found) found.set(k, list.filter((md) => !inUse.has(md.url) && (inUse.add(md.url), true)));
    for (const m of [...fresh.messages].reverse()) {
      if (m.role !== 'assistant') continue;
      m.content = m.content.replace(BLOCK, (all, json) => {
        try {
          const list = JSON.parse(json) as Profile[];
          let hit = false;
          for (const p of list) {
            // What a looked-at picture turned out to be (or drop it, if it was site artwork).
            if (p.media?.some((md) => sortedNow.has(md.url))) {
              p.media = p.media.flatMap((md) => (sortedNow.has(md.url) && !md.confirmed ? (sortedNow.get(md.url) ? [{ ...md, ...sortedNow.get(md.url)!, confirmed: md.confirmed }] : []) : [md]));
              hit = true;
            }
            const key = p.name.toLowerCase();
            const got = found.get(key);
            if (!got) continue;
            p.mediaTried = true;
            const more = p.mediaMore;
            delete p.mediaMore;
            if (!placed.has(key) && got.length) {
              if (!(p.media || []).length) p.media = got;
              else if (more) p.media = [...p.media!, ...got.filter((g) => !p.media!.some((x) => x.url === g.url))].slice(0, 16);
            }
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
  return NextResponse.json({ ok: true, done: batch.length + lookNow.length, left: Math.max(0, todo.length - batch.length) + Math.max(0, unseen.length - lookNow.length), found: [...found.values()].reduce((n, l) => n + l.length, 0) });
}
