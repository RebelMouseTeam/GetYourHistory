// Everything a family's history is built from, taken from its saved conversation — no AI needed.
import { parseAnswer, type Profile } from './blocks';
import { confirmedPeople, type ChatMessage, type Person } from './types';

const fold = (t = '') => t.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');

/** Latest profile of every researched person, with all their stories merged. */
export function familyProfiles(messages: ChatMessage[]): Profile[] {
  const m = new Map<string, Profile>();
  for (const msg of messages)
    if (msg.role === 'assistant')
      for (const p of parseAnswer(msg.content).profiles) {
        const k = p.name.toLowerCase();
        const old = m.get(k);
        const have = new Set((old?.stories || []).map((x) => x.title));
        m.set(k, { ...old, ...p, summary: p.summary || old?.summary, interest: p.interest ?? old?.interest, media: p.media?.length ? p.media : old?.media, stories: [...(old?.stories || []), ...p.stories.filter((x) => !have.has(x.title))] });
      }
  return [...m.values()];
}

/** The written life stories, by folded name, from the "Generate the stories" answers. */
export function writtenStories(messages: ChatMessage[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of messages) {
    if (m.role !== 'assistant' || !m.stories) continue;
    const text = m.content.replace(/```profiles[\s\S]*?```/g, '');
    for (const chunk of text.split(/^### /m).slice(1)) {
      const nl = chunk.indexOf('\n');
      const head = nl < 0 ? chunk : chunk.slice(0, nl);
      if (/^Sources\b/i.test(head)) continue;
      const name = head.replace(/\s+—.*$/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
      const body = (nl < 0 ? '' : chunk.slice(nl + 1)).trim();
      if (name && body && !/^_No stories found/.test(body)) out.set(fold(name), body);
    }
  }
  return out;
}

/** Folds research filed under a merged name into the person the family kept — under the kept name only. */
export function foldAliases(profiles: Profile[], people: Person[]): Profile[] {
  const alias = new Map<string, string>(); // folded other-name → kept name
  for (const p of people) for (const a of p.aka || []) alias.set(fold(a), p.name);
  if (!alias.size) return profiles;
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const out = new Map<string, Profile>();
  for (const pr of profiles) {
    const kept = alias.get(fold(pr.name));
    if (!kept) {
      const old = out.get(fold(pr.name));
      out.set(fold(pr.name), old ? { ...old, ...pr, stories: [...pr.stories, ...old.stories], media: [...(pr.media || []), ...(old.media || [])] } : pr);
      continue;
    }
    // Their own name replaces the other one everywhere in the text.
    const re = new RegExp(esc(pr.name), 'g');
    const first = new RegExp(`\\b${esc(pr.name.split(/\s+/)[0])}\\b`, 'g');
    const swap = (t?: string) => (t ? t.replace(re, kept).replace(first, kept.split(/\s+/)[0]) : t);
    const moved: Profile = { ...pr, name: kept, summary: swap(pr.summary), stories: pr.stories.map((s) => ({ ...s, title: swap(s.title)!, text: swap(s.text)! })), media: (pr.media || []).map((m) => ({ ...m, caption: swap(m.caption) || '' })) };
    const old = out.get(fold(kept));
    out.set(fold(kept), old ? { ...moved, ...old, summary: old.summary || moved.summary, stories: [...old.stories, ...moved.stories.filter((s) => !old.stories.some((x) => x.title === s.title))], media: [...(old.media || []), ...(moved.media || [])] } : moved);
  }
  return [...out.values()];
}

export function familyData(messages: ChatMessage[]): { profiles: Profile[]; people: Person[]; written: Map<string, string> } {
  const people = confirmedPeople(messages);
  const written = writtenStories(messages);
  // A story written under a merged name is dropped: the person's story is told under their own name.
  for (const p of people) for (const a of p.aka || []) written.delete(fold(a));
  return { profiles: foldAliases(familyProfiles(messages), people), people, written };
}

export type PhotoVerdict = 'yes' | 'no' | 'story';

/** Records the family's answer about one picture, wherever it appears in an answer's saved profiles:
 *  "yes" confirms it (a portrait stays a portrait), "story" keeps it in the story but not as a picture of the
 *  person, and "no" removes it so it is never shown again. */
export function markPhoto(content: string, url: string, verdict: PhotoVerdict): string {
  return content.replace(/```profiles\n([\s\S]*?)\n```/g, (all, json) => {
    try {
      const list = JSON.parse(json) as Profile[];
      let hit = false;
      for (const p of list) {
        if (!p.media?.some((m) => m.url === url)) continue;
        hit = true;
        p.media = verdict === 'no' ? p.media.filter((m) => m.url !== url) : p.media.map((m) => (m.url === url ? { ...m, confirmed: true, ...(verdict === 'story' && m.kind === 'portrait' ? { kind: 'event' } : {}) } : m));
      }
      return hit ? '```profiles\n' + JSON.stringify(list) + '\n```' : all;
    } catch {
      return all;
    }
  });
}
