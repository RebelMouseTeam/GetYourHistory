export interface AnswerMeta {
  tier: string;
  model: string;
  modelName: string;
  cost: number; // USD for this answer
  searches: number;
  seconds: number;
  inputTokens: number;
  outputTokens: number;
  searchWidget?: string; // Google Search suggestions HTML (shown under Gemini answers, required by Google)
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  at: string; // ISO time
  meta?: AnswerMeta;
  /** On the family's first message: what kind of tree this is (their own family, a famous person, or fiction). */
  subject?: { kind: 'family' | 'celebrity' | 'fiction'; who?: string; work?: string };
  /** Set when this user message is a tapped (confirmed) match — free, not counted as a question. */
  pick?: Person;
  /** Set when this user message submits a reviewed list of relatives — free. */
  batch?: { kept: Person[]; removed: string[] };
  /** Assistant answer served from our own archive (free). */
  archive?: boolean;
  /** User asked to search the web even though the archive had matches. */
  web?: boolean;
  /** "Generate the stories": this answer reveals every story found so far. */
  stories?: boolean;
  /** Files the visitor uploaded (read by AI / imported); originals aren't kept. */
  uploads?: { id?: string; name: string; kind: string; title: string; thumb?: boolean }[];
}

/** A person the visitor confirmed as family. generation: 0 = the first person, -1 parents, -2 grandparents, +1 children. */
export interface Person {
  n: number;
  name: string;
  years?: string;
  relation?: string;
  generation?: number;
  details?: string;
  source?: string;
  pid?: string; // archive id
  rel?: string;
  of?: string;
  of_pid?: string;
  interest?: number;
  stories?: number;
  living?: boolean; // said to be living by the family (kept private to them)
  side?: boolean; // in the tree but off the main line (e.g. a later wife): never searched unless asked
  manual?: boolean; // typed in by the family, not found in a search
  corrected?: string; // facts the family corrected — they override the records
  aka?: string[]; // other names the records use for this same person (merged by the family; never shown)
  again?: boolean; // the family asked for a fresh search of this person
  birth_place?: string;
}

/** Is this person (probably) alive? What the family said wins; otherwise no death year and born within
 *  the last 100 years — or no dates at all and in the starting generation or younger. */
export function isLiving(p: { years?: string; living?: boolean; generation?: number; details?: string }): boolean {
  if (p.living !== undefined) return p.living;
  // A character from a story is never a living relative to protect.
  if (/^\s*fictional\b/i.test(p.details || '') || /fiction/i.test(p.years || '')) return false;
  const y = p.years || '';
  if (/\b(d\.|died|death|†)/i.test(y)) return false;
  const years = (y.match(/\d{4}/g) || []).map(Number);
  if (years.length >= 2) return false;
  if (years.length === 1) return years[0] >= new Date().getFullYear() - 100;
  if (/\b(died|passed away|buried|obituary)\b/i.test(p.details || '')) return false;
  return (p.generation ?? -1) >= 0;
}

/** Everyone confirmed in a family, in the order they were confirmed. */
export function confirmedPeople(messages: ChatMessage[]): Person[] {
  const out: Person[] = [];
  const seen = new Set<string>();
  const add = (p: Person) => {
    const key = p.pid && !p.pid.startsWith('tmp_') ? p.pid : `${p.name.toLowerCase().replace(/[^a-z]/g, '')}|${(p.years || '').replace(/\D/g, '').slice(0, 4)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(p);
  };
  for (const m of messages) {
    if (m.pick) add({ ...m.pick, generation: m.pick.generation ?? 0 });
    if (m.batch) m.batch.kept.forEach(add);
  }
  return placeGenerations(mergeDuplicates(out));
}

/**
 * The same person confirmed twice under slightly different names ("Harold Woodhouse" and
 * "Harold Edward Woodhouse Ybarrondo", both 1896–1942) becomes one person: the fuller name and
 * details win, and anyone related "of" the other name now points to the kept one.
 */
export function mergeDuplicates(people: Person[]): Person[] {
  const words = (s = '') => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !['de', 'la', 'del', 'y', 'van', 'von'].includes(w));
  const yrs = (s = '') => (s.match(/\d{4}/g) || []).join('-');
  void yrs;
  void words;
  const same = (a: Person, b: Person) => samePerson(a, b);
  const kept: Person[] = [];
  const alias = new Map<string, string>(); // dropped name → kept name
  for (const p of people) {
    const k = kept.findIndex((q) => same(q, p));
    if (k < 0) {
      kept.push({ ...p });
      continue;
    }
    const q = kept[k];
    const [main, other] = p.name.length > q.name.length ? [p, q] : [q, p];
    kept[k] = { ...other, ...Object.fromEntries(Object.entries(main).filter(([, v]) => v !== undefined && v !== null && v !== '')), name: main.name } as Person;
    alias.set(other.name, main.name);
  }
  if (!alias.size) return kept;
  return kept.map((p) => (p.of && alias.has(p.of) ? { ...p, of: alias.get(p.of)!, of_pid: undefined } : p));
}

/**
 * Are two records the same person? Same first name, the shorter name's words all in the longer one
 * (at least first + last), birth years within 3 (or one has none), and death years not conflicting.
 */
export function samePerson(a: { name: string; years?: string; aka?: string[] }, b: { name: string; years?: string; aka?: string[] }): boolean {
  // Names the family merged are the same person, whatever the records call them.
  const plain = (s = '') => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
  if ((a.aka || []).some((n) => plain(n) === plain(b.name)) || (b.aka || []).some((n) => plain(n) === plain(a.name))) return true;
  const words = (s = '') => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !['de', 'la', 'del', 'y', 'van', 'von', 'abt', 'about', 'born'].includes(w));
  const wa = words(a.name), wb = words(b.name);
  if (wa.length < 2 || wb.length < 2 || wa[0] !== wb[0]) return false;
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  if (!short.every((w) => long.includes(w))) return false;
  const ys = (y?: string) => (y || '').match(/\d{4}/g)?.map(Number) || [];
  // "–1946", "d. 1946" and "died 1946" give only the year of death; "1891–c.1946" gives both.
  const life = (y?: string): [number | undefined, number | undefined] => (/^\s*(d\.|died|[–—-])/i.test(y || '') ? [undefined, ys(y)[0]] : [ys(y)[0], ys(y)[1]]);
  const [ab, ad] = life(a.years);
  const [bb, bd] = life(b.years);
  if (ab && bb && Math.abs(ab - bb) > 3) return false;
  if (ad && bd && Math.abs(ad - bd) > 3) return false;
  return true;
}

/** How many generations the tree spans, oldest to youngest (e.g. great-grandparents → children = 5). */
export function generationSpan(people: Person[]): number {
  if (!people.length) return 0;
  const g = people.map((p) => p.generation ?? 0);
  return Math.max(...g) - Math.min(...g) + 1;
}

/** Generations between a person and the one they are related to ("father" → -1, "grandson" → +2). */
export function relDelta(rel?: string): number | undefined {
  const r = (rel || '').toLowerCase().trim();
  if (/^(father|mother|parent)$/.test(r)) return -1;
  if (/^(son|daughter|child)$/.test(r)) return 1;
  if (/^(husband|wife|spouse|brother|sister|sibling)$/.test(r)) return 0;
  const greats = (r.match(/great/g) || []).length;
  if (/grand(father|mother|parent)/.test(r)) return -2 - greats;
  if (/grand(son|daughter|child)/.test(r)) return 2 + greats;
  if (/uncle|aunt/.test(r)) return -1;
  if (/nephew|niece/.test(r)) return 1;
  if (/cousin|in-law/.test(r)) return 0;
  return undefined;
}

/**
 * Works out every person's generation from who they're related to, starting from the first
 * person confirmed (generation 0). Fixes people stored with a generation counted from the wrong
 * person (e.g. "father of Francis" placed as a parent of the starting person).
 */
export function placeGenerations(people: Person[]): Person[] {
  if (!people.length) return people;
  const fold = (s = '') => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
  const gen = new Map<Person, number>();
  const byPid = new Map(people.filter((p) => p.pid).map((p) => [p.pid!, p]));
  const byName = new Map(people.map((p) => [fold(p.name), p]));
  const root = people.find((p) => !p.of) || people[0];
  gen.set(root, root.generation ?? 0);
  for (let pass = 0; pass < people.length && gen.size < people.length; pass++) {
    let moved = false;
    for (const p of people) {
      if (gen.has(p)) continue;
      const anchor = (p.of_pid && byPid.get(p.of_pid)) || (p.of && byName.get(fold(p.of)));
      const d = relDelta(p.rel);
      if (anchor && anchor !== p && gen.has(anchor) && d !== undefined) {
        gen.set(p, gen.get(anchor)! + d);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return people.map((p) => (gen.has(p) ? { ...p, generation: gen.get(p)! } : p));
}

/** "Ready" = enough for a great family document and video. */
export const READY_PEOPLE = 20;
export const READY_GENERATIONS = 3;

/** Free match taps allowed per family, as a cost safety net. */
export const MAX_FREE_PICKS = 200; // free confirm rounds (single taps + submits) per family

export interface Conversation {
  id: string;
  visitor_id: string;
  created_at: string;
  updated_at: string;
  title: string;
  messages: ChatMessage[];
  cost_usd: number;
  /** Paywall: people searched in this family, searches bought, and docs/videos bought. */
  people_searched?: number;
  people_purchased?: number;
  purchases?: string[];
}

export interface Visitor {
  id: string;
  created_at: string;
  questions_used: number;
  questions_purchased: number; // paid packs + tester top-ups
}

export const FREE_QUESTIONS = 5;
export const PACK_SIZE = 10;
export const PACK_PRICE = 9.99;

export interface Quota {
  used: number;
  limit: number;
  remaining: number;
  free: number;
  /** Per family: docs/videos bought and searches bought. */
  purchases?: string[];
  bought?: number;
}

/** A family's search allowance: 20 people free, plus any packs bought. */
export function familyQuota(c?: { people_searched?: number; people_purchased?: number; purchases?: string[] } | null): Quota & { purchases: string[]; bought: number } {
  const used = Number(c?.people_searched || 0);
  const bought = Number(c?.people_purchased || 0);
  const limit = 20 + bought; // FREE_PEOPLE + packs of PEOPLE_PACK
  return { used, limit, remaining: Math.max(0, limit - used), free: 20, purchases: c?.purchases || [], bought };
}

export function quotaOf(v: Visitor): Quota {
  const limit = FREE_QUESTIONS + v.questions_purchased;
  return { used: v.questions_used, limit, remaining: Math.max(0, limit - v.questions_used), free: FREE_QUESTIONS };
}
