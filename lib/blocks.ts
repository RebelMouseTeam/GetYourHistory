// Parses the structured blocks the historian puts in its answers. Shared by the
// server (to store candidates) and the browser (to render clickable cards while streaming).

export interface Candidate {
  name: string;
  years?: string;
  relation?: string; // e.g. "Father of Robert James Miller"
  generation?: number; // relative to the first confirmed person: -1 parents, -2 grandparents, 0 spouse/siblings, +1 children
  confidence?: 'verified' | 'likely' | 'possible';
  details?: string;
  rel?: string; // direct relationship to `of`: father, mother, husband, wife, son, daughter, brother, sister
  of?: string; // name of the person they are related to
  of_pid?: string; // archive id of that person, when known
  pid?: string; // archive id, when this person is already in our archive
  archive?: boolean; // came from our own archive (free)
  interest?: number; // 0–10 story grade
  stories?: number; // how many stories found
  hook?: string; // most interesting story, one line
  birth_place?: string;
  death_place?: string;
  upload_id?: string; // found in this uploaded file
  living?: boolean; // said to be living by the family
  aka?: string[]; // other names the family says are this same person
  side?: boolean; // added to the tree without searching their own family
  hold?: boolean; // on the line, added now and searched later (the family was out of searches)
  corrected?: string; // facts the family corrected, in words — they override the records
  _orig?: Candidate; // the card as the records had it (what the shared archive keeps)
  manual?: boolean; // typed in by the family
  nosearch?: boolean; // added exactly as the family typed them: no search, not in the shared archive
  source?: string;
  image?: string; // portrait or photo (direct image link)
  earlier?: boolean; // found in an earlier round, still undecided
  rejected?: boolean; // marked "not our family" before, found again
}

export interface Profile {
  name: string;
  pid?: string;
  years?: string;
  relation?: string;
  generation?: number;
  interest?: number;
  summary?: string;
  stories: { title: string; text: string; source?: string }[];
  media?: { url: string; kind: string; caption?: string; page?: string; credit?: string; confirmed?: boolean; seen?: boolean }[];
  sources?: string[];
  mediaMore?: boolean; // the family asked for more pictures of this person and their places
  mediaTried?: boolean; // pictures have been looked for (so we don't look again on every visit)
}

export interface ParsedAnswer {
  text: string; // prose with the blocks removed
  before: string; // prose before the candidates block (cards render here)
  after: string; // prose after it (e.g. Sources)
  candidates: Candidate[] | null;
  profiles: Profile[];
  followups: string[];
  pending: 'candidates' | 'followups' | 'profiles' | null; // a block that is still streaming in
}

const FENCE = /```(candidates|followups|profiles)\s*([\s\S]*?)```/g;

function safeJson<T>(s: string): T | null {
  try {
    return JSON.parse(s.trim()) as T;
  } catch {
    return null;
  }
}

/** Removes contact details (phone numbers, emails, street addresses) from text about a person. */
export function scrubContact(t = ''): string {
  return t
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '')
    .replace(/(?:\+?\d{1,2}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, '')
    .replace(/\b\d{1,5}\s+(?:[A-Z][\w'.]*\s){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Way|Place|Pl)\b\.?(?:,?\s*(?:Apt|Unit|Suite|#)\s*\w+)?/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;])/g, '$1')
    .trim();
}

/** A correction typed by the family on a card or in the tree. */
export interface Facts {
  name?: string;
  born?: string; // year
  died?: string; // year
  born_in?: string;
  lived_in?: string;
  note?: string;
  aka?: string; // other names for the same person, separated by commas
  rel?: string; // "husband", "sister"… when the records tied them to the wrong person
  of?: string; // the person they are really related to
  // When that person isn't in the tree yet, how THEY fit in ("sister" of "Vange Berry"):
  of_rel?: string;
  of_of?: string;
}

export const RELS = ['father', 'mother', 'husband', 'wife', 'son', 'daughter', 'brother', 'sister'] as const;

const tidy = (v: unknown, n: number) => String(v ?? '').replace(/[<>`]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Applies the family's corrections to a person. Their word wins: the corrected facts lead the details
 *  and are kept in \`corrected\` so later research and stories treat them as true. */
export function applyFacts<T extends { name: string; years?: string; details?: string; birth_place?: string; living?: boolean; corrected?: string; aka?: string[] }>(c: T, raw: Facts): T {
  const e = { name: tidy(raw?.name, 80), born: tidy(raw?.born, 4).replace(/\D/g, ''), died: tidy(raw?.died, 4).replace(/\D/g, ''), born_in: tidy(raw?.born_in, 80), lived_in: tidy(raw?.lived_in, 80), note: tidy(raw?.note, 240) };
  const ys = (c.years || '').match(/\d{4}/g) || [];
  const born = e.born || ys[0] || '';
  const died = e.died || (ys.length > 1 ? ys[1] : '');
  const years = e.born || e.died ? (born && died ? `${born}–${died}` : born ? `${born}–` : died ? `d. ${died}` : c.years) : c.years;
  let details = c.details || '';
  if (e.born_in) details = details.replace(/\b(?:was\s+)?born\s+(?:in|at|near)\s+[^;.]*[;.]?\s*/gi, '');
  if (e.lived_in) details = details.replace(/\b(?:lives|lived|living|grew up)\s+in\s+[^;.]*[;.]?\s*/gi, '');
  const alive = c.living ?? !died;
  const lead = [e.born_in && `Born in ${e.born_in}`, e.lived_in && `${alive ? 'Lives' : 'Lived'} in ${e.lived_in}`, e.note].filter(Boolean).join('; ');
  if (lead) details = `${lead}${details ? `; ${details[0].toLowerCase() === details[0] ? details : details[0].toLowerCase() + details.slice(1)}` : ''}`.slice(0, 400);
  const said = [e.name && e.name !== c.name && `name is ${e.name}`, e.born && `born in ${e.born}`, e.born_in && `born in ${e.born_in}`, e.died && `died in ${e.died}`, e.lived_in && `${alive ? 'lives' : 'lived'} in ${e.lived_in}`, e.note].filter(Boolean).join('; ');
  // Other names for the same person: what they typed, the name being replaced, and "same person as X and Y" in the note.
  const names = (t: string) => t.split(/\s*(?:,|;|\/|\band\b|\bor\b)\s*/i).map((x) => tidy(x, 80)).filter((x) => x.length > 1);
  const fromNote = /same person as\s+(.+)/i.exec(tidy(raw?.note, 240))?.[1] || /also known as\s+(.+)/i.exec(tidy(raw?.note, 240))?.[1] || '';
  const newName = e.name || c.name;
  const aka = [...new Set([...(c.aka || []), ...names(tidy(raw?.aka, 200)), ...names(fromNote.replace(/[.]+$/, '')), ...(e.name && e.name !== c.name ? [c.name] : [])])].filter((n) => n.toLowerCase() !== newName.toLowerCase()).slice(0, 8);
  const akaNew = aka.length !== (c.aka || []).length;
  // Related to someone else than the records said.
  const rel = (RELS as readonly string[]).includes(tidy(raw?.rel, 20).toLowerCase()) ? tidy(raw?.rel, 20).toLowerCase() : '';
  const of = tidy(raw?.of, 80);
  const was = c as { rel?: string; of?: string };
  const relinked = !!rel && !!of && (rel !== (was.rel || '').toLowerCase() || of !== was.of);
  if (relinked) {
    const link = { rel, of, relation: `${rel[0].toUpperCase()}${rel.slice(1)} of ${of}`, of_pid: undefined };
    const told = `is the ${rel} of ${of}${was.of && was.of !== of ? `, not of ${was.of}` : ''}`;
    const base = !said && !akaNew ? c : !said ? { ...c, aka } : { ...c, name: e.name || c.name, years, details: details || undefined, birth_place: e.born_in || c.birth_place, ...(aka.length ? { aka } : {}) };
    return { ...base, ...link, corrected: [c.corrected, said, told].filter(Boolean).join('; ').slice(0, 500) } as T;
  }
  if (!said && !akaNew) return c;
  if (!said) return { ...c, aka };
  return { ...c, name: e.name || c.name, years, details: details || undefined, birth_place: e.born_in || c.birth_place, corrected: [c.corrected, said].filter(Boolean).join('; ').slice(0, 500), ...(aka.length ? { aka } : {}) };
}

export function parseAnswer(content: string): ParsedAnswer {
  let candidates: Candidate[] | null = null;
  const SPLIT = '\u0000CARDS\u0000';
  let followups: string[] = [];
  let profiles: Profile[] = [];
  let text = content.replace(FENCE, (_m, kind: string, body: string) => {
    const v = safeJson<unknown>(body);
    if (kind === 'candidates' && Array.isArray(v)) {
      candidates = (v as Candidate[])
        .filter((c) => c && typeof c.name === 'string' && c.name.trim())
        .slice(0, 60)
        .map((c) => ({
          name: String(c.name).slice(0, 120),
          relation: c.relation ? String(c.relation).slice(0, 80) : undefined,
          generation: Number.isFinite(Number(c.generation)) && c.generation !== null && c.generation !== undefined ? Math.max(-12, Math.min(4, Math.round(Number(c.generation)))) : undefined,
          confidence: c.confidence === 'verified' || c.confidence === 'likely' || c.confidence === 'possible' ? c.confidence : undefined,
          rel: c.rel ? String(c.rel).toLowerCase().slice(0, 30) : undefined,
          of: c.of ? String(c.of).slice(0, 120) : undefined,
          of_pid: typeof c.of_pid === 'string' ? c.of_pid.slice(0, 40) : undefined,
          pid: typeof c.pid === 'string' ? c.pid.slice(0, 40) : undefined,
          archive: c.archive === true || undefined,
          interest: Number.isFinite(Number(c.interest)) && c.interest != null ? Math.max(0, Math.min(10, Math.round(Number(c.interest)))) : undefined,
          stories: Number.isFinite(Number(c.stories)) && c.stories != null ? Math.max(0, Math.round(Number(c.stories))) : undefined,
          hook: c.hook ? String(c.hook).slice(0, 160) : undefined,
          birth_place: c.birth_place ? String(c.birth_place).slice(0, 120) : undefined,
          death_place: c.death_place ? String(c.death_place).slice(0, 120) : undefined,
          upload_id: typeof c.upload_id === 'string' ? c.upload_id.slice(0, 40) : undefined,
          years: c.years ? String(c.years).slice(0, 40) : undefined,
          details: c.details ? scrubContact(String(c.details)).slice(0, 400) : undefined,
          living: typeof c.living === 'boolean' ? c.living : undefined,
          manual: c.manual === true || undefined,
          source: typeof c.source === 'string' && /^https?:\/\//.test(c.source) ? c.source : undefined,
          image: typeof c.image === 'string' && /^https:\/\//.test(c.image) ? c.image : undefined,
          earlier: c.earlier === true || undefined,
          rejected: c.rejected === true || undefined,
        }));
      return SPLIT;
    }
    if (kind === 'profiles' && Array.isArray(v)) {
      profiles = (v as Profile[]).filter((p) => p && typeof p.name === 'string').slice(0, 40).map((p) => ({ ...p, stories: Array.isArray(p.stories) ? p.stories.filter((x) => x && x.text).slice(0, 12) : [] }));
      return '';
    }
    if (kind === 'followups' && Array.isArray(v)) followups = (v as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 4);
    return '';
  });
  // An opening fence without its closing fence = block still streaming.
  let pending: ParsedAnswer['pending'] = null;
  const open = text.match(/```(candidates|followups|profiles)[\s\S]*$/);
  if (open) {
    pending = open[1] as ParsedAnswer['pending'];
    text = text.slice(0, open.index);
  }
  text = text.replace(/^Tap anyone who belongs.*$/m, '');
  const [before, after = ''] = text.split(SPLIT);
  return { text: text.replace(SPLIT, '').trim(), before: before.trim(), after: after.replace(SPLIT, '').trim(), candidates, profiles, followups, pending };
}

/** What we send to the historian when someone taps (or types) a candidate number. */
export function pickMessage(n: number, c: Candidate) {
  const who = `${c.name}${c.years ? ` (${c.years})` : ''}${c.relation ? ` — ${c.relation}` : ''}`;
  return `✓ Confirmed #${n}: ${who}.${c.details ? ` What you found: ${c.details}` : ''}${c.source ? ` Record: ${c.source}` : ''}`;
}

/** What we send when the visitor submits a reviewed list of relatives. */
export function batchMessage(kept: Candidate[], removed: Candidate[]) {
  const line = (c: Candidate) =>
    `- ${c.name}${c.years ? ` (${c.years})` : ''}${c.relation ? ` — ${c.relation}` : c.rel && c.of ? ` — ${c.rel} of ${c.of}` : ''}${c.generation !== undefined ? ` [generation ${c.generation}]` : ''}${c.details ? `: ${c.details}` : ''}${c.source ? ` Record: ${c.source}` : ''}`;
  return [
    ...(kept.length ? [`✓ Confirmed ${kept.length} relative${kept.length === 1 ? '' : 's'}:`, ...kept.map(line)] : []),
    ...(removed.length ? [kept.length ? '' : '', `✕ Not our family: ${removed.map((c) => c.name).join('; ')}`] : []),
  ].join('\n').trim();
}

/** Human label for how far back a tree reaches. */
export function generationLabel(back: number) {
  if (back <= 0) return 'Starting generation';
  if (back === 1) return 'Parents';
  if (back === 2) return 'Grandparents';
  if (back === 3) return 'Great-grandparents';
  return `${back - 2}× great-grandparents`;
}

/** The candidate list in the most recent assistant message. */
/**
 * The list still waiting for ✓ / ✕: the latest answer that has one, until the visitor submits it
 * (a later question, upload or "Generate the stories" doesn't close it).
 */
export function openListIndex(messages: { role: string; content: string; batch?: unknown; pick?: unknown }[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user' && (m.batch || m.pick)) return -1;
    if (m.role === 'assistant' && parseAnswer(m.content).candidates?.length) return i;
  }
  return -1;
}

export function lastCandidates(messages: { role: string; content: string; batch?: unknown; pick?: unknown }[]): Candidate[] | null {
  const i = openListIndex(messages);
  return i >= 0 ? parseAnswer(messages[i].content).candidates : null;
}
