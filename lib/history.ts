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

export function familyData(messages: ChatMessage[]): { profiles: Profile[]; people: Person[]; written: Map<string, string> } {
  return { profiles: familyProfiles(messages), people: confirmedPeople(messages), written: writtenStories(messages) };
}
