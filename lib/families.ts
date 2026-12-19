import 'server-only';
import type { Profile } from './blocks';
import { familyData } from './history';
import { getConversation, getOrCreateVisitor, listConversations, saveConversation } from './store';
import { confirmedPeople, generationSpan, samePerson, type ChatMessage, type Conversation, type Person } from './types';

// One family, one place. Starting the same family again continues the existing one, and copies
// made earlier are merged into the most complete one (the others are archived, never deleted).

const norm = (t = '') => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const firstQuestion = (c: Conversation) => c.messages.find((m) => m.role === 'user')?.content || c.title || '';

/** The people a family starts from (generation 0, or the first few confirmed). */
function roots(c: Conversation): Person[] {
  const ppl = confirmedPeople(c.messages);
  const zero = ppl.filter((p) => (p.generation ?? 0) === 0);
  return (zero.length ? zero : ppl).slice(0, 4);
}

/** Are these two the same family? Same first question, or they start from the same person. */
export function sameFamily(a: Conversation, b: Conversation) {
  const qa = norm(firstQuestion(a));
  if (qa.length > 12 && qa === norm(firstQuestion(b))) return true;
  const ra = roots(a);
  const rb = roots(b);
  return ra.length > 0 && rb.length > 0 && samePerson(ra[0], rb[0]);
}

/** How complete a family is: what was bought, then written stories, then people and research. */
function completeness(c: Conversation) {
  const d = familyData(c.messages);
  return (c.purchases?.length || 0) * 1e6 + d.written.size * 1e4 + d.people.length * 10 + d.profiles.length;
}

/** Folds the other copies' people and research into the primary family. */
function mergeInto(primary: Conversation, others: Conversation[]) {
  const have = confirmedPeople(primary.messages);
  const known = new Set(familyData(primary.messages).profiles.map((p) => p.name.toLowerCase()));
  const extra: Person[] = [];
  const profiles = new Map<string, Profile>();
  for (const c of others) {
    const ppl = confirmedPeople(c.messages);
    // A copy saved while the tree was being placed wrongly (generations off the chart) isn't trusted.
    if (generationSpan(ppl) > 10) continue;
    for (const p of ppl) if (![...have, ...extra].some((q) => samePerson(q, p))) extra.push({ ...p, pid: p.pid && !p.pid.startsWith('tmp_') ? p.pid : undefined });
    for (const pr of familyData(c.messages).profiles) {
      const k = pr.name.toLowerCase();
      if (known.has(k)) continue;
      const old = profiles.get(k);
      if (!old || pr.stories.length + (pr.media?.length || 0) > old.stories.length + (old.media?.length || 0)) profiles.set(k, pr);
    }
  }
  const at = new Date().toISOString();
  const add: ChatMessage[] = [];
  if (extra.length) add.push({ role: 'user', content: `Merged ${extra.length} more people from earlier searches of this family`, at, batch: { kept: extra, removed: [] } });
  const list = [...profiles.values()];
  for (let i = 0; i < list.length; i += 40)
    add.push({ role: 'assistant', content: `Research for ${Math.min(40, list.length - i)} more relatives, merged from earlier searches.\n\n\`\`\`profiles\n${JSON.stringify(list.slice(i, i + 40))}\n\`\`\``, at });
  primary.messages.push(...add);
  primary.people_purchased = Math.max(primary.people_purchased || 0, ...others.map((o) => o.people_purchased || 0));
  primary.purchases = [...new Set([...(primary.purchases || []), ...others.flatMap((o) => o.purchases || [])])];
  primary.updated_at = at;
  return extra.length;
}

/** Merges every set of duplicate families a visitor has. Returns how many copies were folded in. */
export async function dedupeFamilies(vid: string): Promise<number> {
  const list = await listConversations(vid);
  if (list.length < 2) return 0;
  const convs = (await Promise.all(list.map((s) => getConversation(s.id, vid)))).filter((c): c is Conversation => !!c);
  const groups: Conversation[][] = [];
  for (const c of convs) {
    const g = groups.find((g) => g.some((x) => sameFamily(x, c)));
    if (g) g.push(c);
    else groups.push([c]);
  }
  let folded = 0;
  const archive = `archived:${vid}`;
  if (groups.some((g) => g.length > 1)) await getOrCreateVisitor(archive); // archived copies need an owner row
  for (const g of groups) {
    if (g.length < 2) continue;
    g.sort((a, b) => completeness(b) - completeness(a));
    const [primary, ...others] = g;
    mergeInto(primary, others);
    await saveConversation(primary);
    // Archived, not deleted: moved out of the visitor's list but kept.
    for (const o of others) await saveConversation({ ...o, visitor_id: archive });
    folded += others.length;
  }
  return folded;
}

/** The visitor's existing family that a new first question belongs to, if any. */
export async function existingFamilyFor(vid: string, question: string): Promise<Conversation | null> {
  const q = norm(question);
  if (q.length < 8) return null;
  const list = await listConversations(vid);
  for (const s of list) {
    const c = await getConversation(s.id, vid);
    if (!c) continue;
    if (norm(firstQuestion(c)) === q) return c;
    // Starts from someone already in this family (their full name appears in the question).
    const rootNames = roots(c).map((p) => norm(p.name)).filter((n) => n.length >= 10);
    if (rootNames.some((n) => q.includes(n))) return c;
  }
  return null;
}
