import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env, hasSupabase } from './config';
import { fold, matchScore, parseName, parseYears, SAME_PERSON, yearOf } from './names';
import { parseGedcom } from './gedcom';
import type { Candidate } from './blocks';

// The shared people archive (see supabase/migrations/*_people_archive.sql).
// Supabase in production; JSON files locally. Every write merges into an existing
// person when the matcher says it's the same person, so trees join up over time.

/** A picture of or about a person: portrait, place, map, record, clipping, grave, ship… */
export interface Media {
  url: string; // direct image link
  kind: string;
  caption?: string;
  page?: string; // web page the image came from
  credit?: string; // who made it and under what licence, or whose it is
  confirmed?: boolean; // the family said "yes, that's them"
  seen?: boolean; // the picture itself has been looked at to say what it shows
}

export interface Story {
  title: string;
  text: string;
  source?: string;
}

export interface ArchivePerson {
  id: string;
  full_name: string;
  given_names: string | null;
  surname: string | null;
  maiden_name: string | null;
  given_key: string;
  surname_key: string;
  maiden_key: string | null;
  sex: 'M' | 'F' | 'U';
  birth_date: string | null;
  birth_year: number | null;
  birth_place: string | null;
  death_date: string | null;
  death_year: number | null;
  death_place: string | null;
  burial_place: string | null;
  occupation: string | null;
  summary: string | null;
  facts: { type: string; date?: string; place?: string; value?: string }[];
  stories: Story[];
  story_count: number;
  media: Media[];
  /** Every relative research found (confirmed or not): name, years, rel, of, details, confidence… */
  relatives_found: Record<string, unknown>[];
  /** The written life story (Markdown), and a fingerprint of the research it was written from. */
  story_md?: string | null;
  story_basis?: string | null;
  story_written_at?: string | null;
  interest: number | null;
  sources: string[];
  ext_ids: Record<string, unknown>;
  origin: 'ai' | 'gedcom' | 'user';
  confirmations: number;
  researched_at: string | null;
  created_at: string;
  updated_at: string;
}

export type PersonInput = Partial<Omit<ArchivePerson, 'id' | 'given_key' | 'surname_key' | 'maiden_key' | 'created_at' | 'updated_at'>> & {
  full_name: string;
  gedSurname?: string;
};

export type Rel = 'father' | 'mother' | 'parent' | 'son' | 'daughter' | 'child' | 'husband' | 'wife' | 'spouse' | 'brother' | 'sister' | 'sibling';

let sb: SupabaseClient | null = null;
const supa = () => (sb ||= createClient(env.supabaseUrl, env.supabaseKey, { auth: { persistSession: false } }));
const DATA_DIR = process.env.VERCEL ? '/tmp/gyh-data' : path.join(process.cwd(), '.data');
const id = () => crypto.randomBytes(9).toString('base64url');

/** False when the archive tables are not in the database yet: archive features switch off quietly. */
let tablesMissing = false;
const missing = (e: { message?: string; code?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message || ''));
function check<T>(r: { data: T; error: any }): T {
  if (r.error) {
    if (missing(r.error)) {
      tablesMissing = true;
      throw new ArchiveOff();
    }
    throw new Error(r.error.message);
  }
  return r.data;
}
export class ArchiveOff extends Error {
  constructor() {
    super('archive tables not installed');
  }
}
export const archiveOn = () => !tablesMissing;

// ---------------------------------------------------------------- local JSON backend
interface LocalDb {
  people: ArchivePerson[];
  rels: { person_id: string; relative_id: string; kind: 'parent' | 'spouse'; detail: Record<string, unknown>; source?: string }[];
  confs: { person_id: string; visitor_id: string; conversation_id?: string; created_at: string }[];
  imports: Record<string, unknown>[];
}
let localCache: LocalDb | null = null;
async function local(): Promise<LocalDb> {
  if (localCache) return localCache;
  try {
    localCache = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'archive.json'), 'utf8'));
  } catch {
    localCache = { people: [], rels: [], confs: [], imports: [] };
  }
  return localCache!;
}
/** Forget the cached local archive (after beta tools delete data). */
export function resetLocalArchiveCache() {
  localCache = null;
}
async function saveLocal() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const p = path.join(DATA_DIR, 'archive.json');
  // Unique temp name: several saves can run at once (e.g. stories written in parallel).
  const tmp = `${p}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(localCache));
  await fs.rename(tmp, p);
}

// ---------------------------------------------------------------- helpers
function keysOf(input: PersonInput) {
  const n = parseName(input.full_name, input.gedSurname);
  return {
    full_name: n.full,
    given_names: input.given_names ?? (n.given || null),
    surname: input.surname ?? (n.surname || null),
    maiden_name: input.maiden_name ?? n.maiden ?? null,
    given_key: n.givenKey,
    surname_key: n.surnameKey,
    maiden_key: n.maidenKey ?? (input.maiden_name ? fold(input.maiden_name).replace(/\s/g, '') : null),
  };
}

function normalise(input: PersonInput): Omit<ArchivePerson, 'id' | 'created_at' | 'updated_at'> {
  const k = keysOf(input);
  const stories = (input.stories || []).filter((s) => s && s.text).slice(0, 20);
  return {
    ...k,
    sex: input.sex === 'M' || input.sex === 'F' ? input.sex : 'U',
    birth_date: input.birth_date ?? null,
    birth_year: input.birth_year ?? yearOf(input.birth_date ?? undefined) ?? null,
    birth_place: input.birth_place ?? null,
    death_date: input.death_date ?? null,
    death_year: input.death_year ?? yearOf(input.death_date ?? undefined) ?? null,
    death_place: input.death_place ?? null,
    burial_place: input.burial_place ?? null,
    occupation: input.occupation ?? null,
    summary: input.summary ?? null,
    facts: input.facts || [],
    stories,
    story_count: stories.length,
    media: (input.media || []).filter((m) => m && /^https:\/\//.test(m.url)).slice(0, 24),
    relatives_found: (input.relatives_found || []).slice(0, 60),
    interest: input.interest ?? null,
    sources: [...new Set(input.sources || [])].slice(0, 40),
    ext_ids: input.ext_ids || {},
    origin: input.origin || 'ai',
    confirmations: 0,
    researched_at: input.researched_at ?? null,
  };
}

/** Fills blanks and unions lists; never overwrites known facts with blanks. */
function merge(old: ArchivePerson, nu: ReturnType<typeof normalise>): Partial<ArchivePerson> {
  const out: Partial<ArchivePerson> = {};
  const fill = <K extends keyof ArchivePerson>(k: K) => {
    if ((old[k] === null || old[k] === '' || old[k] === undefined) && nu[k as keyof typeof nu] != null) (out as any)[k] = nu[k as keyof typeof nu];
  };
  (['given_names', 'surname', 'maiden_name', 'maiden_key', 'birth_date', 'birth_year', 'birth_place', 'death_date', 'death_year', 'death_place', 'burial_place', 'occupation'] as const).forEach(fill);
  if (old.sex === 'U' && nu.sex !== 'U') out.sex = nu.sex;
  if (nu.summary && (!old.summary || nu.researched_at)) out.summary = nu.summary;
  if (nu.interest != null) out.interest = Math.max(old.interest ?? 0, nu.interest);
  if (nu.researched_at) out.researched_at = nu.researched_at;
  const storyKey = (s: Story) => fold(s.title || s.text).slice(0, 60);
  const have = new Set(old.stories.map(storyKey));
  const stories = [...old.stories, ...nu.stories.filter((s) => !have.has(storyKey(s)))].slice(0, 30);
  if (stories.length !== old.stories.length) {
    out.stories = stories;
    out.story_count = stories.length;
  }
  const oldMedia = old.media || [];
  const haveUrl = new Set(oldMedia.map((m) => m.url));
  const media = [...oldMedia, ...nu.media.filter((m) => !haveUrl.has(m.url))].slice(0, 24);
  if (media.length !== oldMedia.length) out.media = media;
  if (nu.relatives_found.length) out.relatives_found = nu.relatives_found;
  const sources = [...new Set([...old.sources, ...nu.sources])].slice(0, 60);
  if (sources.length !== old.sources.length) out.sources = sources;
  const fk = (f: { type: string; date?: string }) => `${f.type}|${f.date || ''}`;
  const hf = new Set(old.facts.map(fk));
  const facts = [...old.facts, ...nu.facts.filter((f) => !hf.has(fk(f)))].slice(0, 60);
  if (facts.length !== old.facts.length) out.facts = facts;
  if (Object.keys(nu.ext_ids).length) out.ext_ids = deepMerge(old.ext_ids, nu.ext_ids);
  return out;
}
const deepMerge = (a: any, b: any): any => {
  const o = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? deepMerge(o[k], v) : v;
  return o;
};

/** People who share a surname/maiden key with any of the given keys. */
async function bySurnameKeys(keys: string[]): Promise<ArchivePerson[]> {
  const ks = [...new Set(keys.filter(Boolean))];
  if (!ks.length) return [];
  if (hasSupabase()) {
    const out: ArchivePerson[] = [];
    for (let i = 0; i < ks.length; i += 80) {
      const chunk = ks.slice(i, i + 80);
      const list = chunk.map((k) => `"${k}"`).join(',');
      out.push(...check(await supa().from('people').select('*').or(`surname_key.in.(${list}),maiden_key.in.(${list})`).limit(2000)) as ArchivePerson[]);
    }
    return out;
  }
  const db = await local();
  const set = new Set(ks);
  return db.people.filter((p) => set.has(p.surname_key) || (p.maiden_key && set.has(p.maiden_key)));
}

function bestMatch(n: ReturnType<typeof normalise>, pool: ArchivePerson[]) {
  let best: ArchivePerson | null = null;
  let score = 0;
  for (const p of pool) {
    const s = matchScore(n, p);
    if (s > score) {
      score = s;
      best = p;
    }
  }
  return score >= SAME_PERSON ? best : null;
}

// ---------------------------------------------------------------- public API

/** Insert a person, or merge into the existing record for the same person. */
export async function upsertPerson(input: PersonInput): Promise<{ person: ArchivePerson; created: boolean }> {
  const n = normalise(input);
  const pool = await bySurnameKeys([n.surname_key, n.maiden_key || '']);
  const match = bestMatch(n, pool);
  const now = new Date().toISOString();
  if (match) {
    const patch = merge(match, n);
    if (Object.keys(patch).length) {
      patch.updated_at = now;
      if (hasSupabase()) check(await supa().from('people').update(patch).eq('id', match.id));
      else {
        Object.assign((await local()).people.find((p) => p.id === match.id)!, patch);
        await saveLocal();
      }
    }
    return { person: { ...match, ...patch }, created: false };
  }
  const row: ArchivePerson = { id: id(), created_at: now, updated_at: now, ...n };
  if (hasSupabase()) check(await supa().from('people').insert(row));
  else {
    (await local()).people.push(row);
    await saveLocal();
  }
  return { person: row, created: true };
}

export async function getPerson(pid: string): Promise<ArchivePerson | null> {
  if (hasSupabase()) return (check(await supa().from('people').select('*').eq('id', pid).maybeSingle()) as ArchivePerson) || null;
  return (await local()).people.find((p) => p.id === pid) || null;
}

/** Saves a person's written life story (reused until the research behind it changes). */
export async function saveStory(pid: string, md: string, basis: string) {
  const patch = { story_md: md, story_basis: basis, story_written_at: new Date().toISOString() };
  if (hasSupabase()) check(await supa().from('people').update(patch).eq('id', pid));
  else {
    const p = (await local()).people.find((x) => x.id === pid);
    if (p) Object.assign(p, patch);
    await saveLocal();
  }
}

/** Saves the pictures found for a person (leaves everything else as it is). */
export async function saveMedia(pid: string, media: Media[]) {
  const patch = { media, updated_at: new Date().toISOString() };
  if (hasSupabase()) check(await supa().from('people').update(patch).eq('id', pid));
  else {
    const p = (await local()).people.find((x) => x.id === pid);
    if (p) Object.assign(p, patch);
    await saveLocal();
  }
}

/** Saves AI research (profile, stories, grade, facts) onto a person. */
export async function saveResearch(pid: string, input: PersonInput & { noStamp?: boolean }) {
  const { noStamp, ...r } = input;
  const old = await getPerson(pid);
  if (!old) return;
  const patch = merge(old, normalise({ ...r, full_name: old.full_name, researched_at: noStamp ? null : new Date().toISOString() }));
  patch.updated_at = new Date().toISOString();
  if (hasSupabase()) check(await supa().from('people').update(patch).eq('id', pid));
  else {
    Object.assign((await local()).people.find((p) => p.id === pid)!, patch);
    await saveLocal();
  }
}

/** Records that a visitor confirmed this person; updates the confirmation count. */
export async function confirmPerson(pid: string, visitorId: string, conversationId?: string) {
  if (hasSupabase()) {
    check(await supa().from('person_confirmations').upsert({ person_id: pid, visitor_id: visitorId, conversation_id: conversationId || null }, { onConflict: 'person_id,visitor_id', ignoreDuplicates: true }));
    const { count } = await supa().from('person_confirmations').select('*', { count: 'exact', head: true }).eq('person_id', pid);
    check(await supa().from('people').update({ confirmations: count || 1 }).eq('id', pid));
    return;
  }
  const db = await local();
  if (!db.confs.find((c) => c.person_id === pid && c.visitor_id === visitorId)) db.confs.push({ person_id: pid, visitor_id: visitorId, conversation_id: conversationId, created_at: new Date().toISOString() });
  const p = db.people.find((x) => x.id === pid);
  if (p) p.confirmations = db.confs.filter((c) => c.person_id === pid).length;
  await saveLocal();
}

/** Link two people. rel describes `relative` relative to `person` (e.g. 'father' = relative is person's father). */
export async function linkPeople(personId: string, relativeId: string, rel: Rel, source = 'ai', detail: Record<string, unknown> = {}) {
  if (personId === relativeId) return;
  let row: { person_id: string; relative_id: string; kind: 'parent' | 'spouse' } | null = null;
  if (rel === 'father' || rel === 'mother' || rel === 'parent') row = { person_id: relativeId, relative_id: personId, kind: 'parent' };
  else if (rel === 'son' || rel === 'daughter' || rel === 'child') row = { person_id: personId, relative_id: relativeId, kind: 'parent' };
  else if (rel === 'husband' || rel === 'wife' || rel === 'spouse') {
    const [a, b] = [personId, relativeId].sort();
    row = { person_id: a, relative_id: b, kind: 'spouse' };
  }
  if (!row) return; // siblings are implied by shared parents
  if (hasSupabase()) {
    check(await supa().from('relationships').upsert({ ...row, detail, source }, { onConflict: 'person_id,relative_id,kind', ignoreDuplicates: true }));
    return;
  }
  const db = await local();
  if (!db.rels.find((r) => r.person_id === row!.person_id && r.relative_id === row!.relative_id && r.kind === row!.kind)) {
    db.rels.push({ ...row, detail, source });
    await saveLocal();
  }
}

export interface Relative {
  rel: Rel;
  person: ArchivePerson;
}

/** Parents, spouses, children and siblings of a person already in the archive. Free. */
export async function relativesOf(pid: string): Promise<Relative[]> {
  type R = { person_id: string; relative_id: string; kind: 'parent' | 'spouse' };
  let rels: R[];
  if (hasSupabase()) {
    rels = check(await supa().from('relationships').select('person_id,relative_id,kind').or(`person_id.eq.${pid},relative_id.eq.${pid}`).limit(200)) as R[];
  } else rels = (await local()).rels.filter((r) => r.person_id === pid || r.relative_id === pid);
  const parents = rels.filter((r) => r.kind === 'parent' && r.relative_id === pid).map((r) => r.person_id);
  const children = rels.filter((r) => r.kind === 'parent' && r.person_id === pid).map((r) => r.relative_id);
  const spouses = rels.filter((r) => r.kind === 'spouse').map((r) => (r.person_id === pid ? r.relative_id : r.person_id));
  let siblings: string[] = [];
  if (parents.length) {
    let kids: R[];
    if (hasSupabase()) kids = check(await supa().from('relationships').select('person_id,relative_id,kind').eq('kind', 'parent').in('person_id', parents).limit(200)) as R[];
    else kids = (await local()).rels.filter((r) => r.kind === 'parent' && parents.includes(r.person_id));
    siblings = [...new Set(kids.map((k) => k.relative_id))].filter((x) => x !== pid);
  }
  const ids = [...new Set([...parents, ...children, ...spouses, ...siblings])];
  if (!ids.length) return [];
  let people: ArchivePerson[];
  if (hasSupabase()) people = check(await supa().from('people').select('*').in('id', ids)) as ArchivePerson[];
  else people = (await local()).people.filter((p) => ids.includes(p.id));
  const byId = new Map(people.map((p) => [p.id, p]));
  const out: Relative[] = [];
  const gendered = (x: ArchivePerson, m: Rel, f: Rel, u: Rel) => (x.sex === 'M' ? m : x.sex === 'F' ? f : u);
  for (const x of parents) byId.get(x) && out.push({ rel: gendered(byId.get(x)!, 'father', 'mother', 'parent'), person: byId.get(x)! });
  for (const x of spouses) byId.get(x) && out.push({ rel: gendered(byId.get(x)!, 'husband', 'wife', 'spouse'), person: byId.get(x)! });
  for (const x of siblings) byId.get(x) && out.push({ rel: gendered(byId.get(x)!, 'brother', 'sister', 'sibling'), person: byId.get(x)! });
  for (const x of children) byId.get(x) && out.push({ rel: gendered(byId.get(x)!, 'son', 'daughter', 'child'), person: byId.get(x)! });
  return out;
}

/**
 * Free first-pass search of the archive for a typed request like
 * "My father Robert Miller, born 1948 in Dayton". Returns ranked people.
 */
export async function searchArchive(text: string, limit = 10): Promise<{ person: ArchivePerson; score: number }[]> {
  const words = fold(text).split(' ').filter((w) => w.length > 1);
  const years = (text.match(/\b(1[0-9]{3}|20[0-9]{2})\b/g) || []).map(Number);
  const pool = await bySurnameKeys(words);
  const out: { person: ArchivePerson; score: number }[] = [];
  for (const p of pool) {
    const given = p.given_key.split(' ').filter(Boolean);
    if (!given.length || !words.includes(given[0])) continue; // first name must be in the request
    let score = 50;
    if (given.slice(1).some((g) => words.includes(g))) score += 5;
    if (p.birth_year && years.length) score += years.some((y) => Math.abs(y - p.birth_year!) <= 2) ? 25 : -30;
    const place = fold(`${p.birth_place || ''} ${p.death_place || ''}`).split(' ').filter((w) => w.length > 3);
    if (place.some((w) => words.includes(w))) score += 15;
    score += Math.min(10, p.confirmations * 2);
    out.push({ person: p, score });
  }
  return out.filter((o) => o.score >= 45).sort((a, b) => b.score - a.score).slice(0, limit);
}

export const yearsLabel = (p: Pick<ArchivePerson, 'birth_year' | 'death_year'>) =>
  p.birth_year && p.death_year ? `${p.birth_year}–${p.death_year}` : p.birth_year ? `b. ${p.birth_year}` : p.death_year ? `d. ${p.death_year}` : undefined;

/** Turns an archive person into a card the chat can show. */
export function toCandidate(p: ArchivePerson, extra: Partial<Candidate> = {}): Candidate {
  const bits = [
    p.birth_place && `Born in ${p.birth_place}`,
    p.death_place && `died in ${p.death_place}`,
    p.occupation,
    p.summary && p.summary.split(/(?<=\.)\s/)[0],
  ].filter(Boolean);
  return {
    name: p.full_name,
    years: yearsLabel(p),
    details: bits.join('; ').slice(0, 300) || undefined,
    source: p.sources.find((s) => /^https?:\/\//.test(s)),
    pid: p.id,
    archive: true,
    interest: p.interest ?? undefined,
    stories: p.story_count || undefined,
    hook: p.stories[0]?.title,
    image: (p.media || []).find((m) => m.kind === 'portrait')?.url,
    confidence: p.confirmations > 0 ? 'verified' : p.origin === 'gedcom' ? 'likely' : undefined,
    birth_place: p.birth_place ?? undefined,
    ...extra,
  };
}

/** Person data from a chat card (before research). */
export function candidateToInput(c: Candidate): PersonInput {
  const y = parseYears(c.years);
  const rel = (c.rel || '').toLowerCase();
  const sex = /father|husband|son|brother|grandfather|uncle|nephew/.test(rel) ? 'M' : /mother|wife|daughter|sister|grandmother|aunt|niece/.test(rel) ? 'F' : 'U';
  return {
    full_name: c.name,
    birth_year: y.birth ?? null,
    death_year: y.death ?? null,
    birth_place: c.birth_place ?? null,
    death_place: c.death_place ?? null,
    sex,
    sources: c.source ? [c.source] : [],
    origin: 'ai',
  };
}

// ---------------------------------------------------------------- GEDCOM import

export interface ImportResult {
  id: string;
  individuals: number;
  families: number;
  created: number;
  merged: number;
  source?: string;
  /** The first people in the file (exports usually list the tree's home person first), as archive rows. */
  starters: ArchivePerson[];
}

/** Parses a GEDCOM file and merges every person and family link into the archive. */
export async function importGedcom(text: string, visitorId: string, filename?: string): Promise<ImportResult> {
  const ged = parseGedcom(text);
  if (!ged.individuals.length) throw new Error('No people found in that file — is it a GEDCOM (.ged) export?');
  if (ged.individuals.length > 50000) throw new Error('That tree is very large (over 50,000 people). Please export a smaller branch.');
  const impId = id();
  const inputs = ged.individuals.map((ind) => {
    const name = ind.name || [ind.given, ind.surname && `/${ind.surname}/`].filter(Boolean).join(' ');
    const surname = ind.surname ?? name.match(/\/([^/]*)\//)?.[1];
    return {
      xref: ind.xref,
      n: normalise({
        full_name: name.replace(/\//g, ' ').replace(/\s+/g, ' ').trim() || 'Unknown',
        gedSurname: surname,
        sex: ind.sex,
        birth_date: ind.birth?.date ?? null,
        birth_place: ind.birth?.place ?? null,
        death_date: ind.death?.date ?? null,
        death_place: ind.death?.place ?? null,
        burial_place: ind.burial?.place ?? null,
        occupation: ind.occupation ?? null,
        summary: ind.notes[0]?.slice(0, 800) ?? null,
        facts: ind.facts,
        sources: ind.sources,
        ext_ids: { gedcom: { [impId]: ind.xref } },
        origin: 'gedcom',
      }),
    };
  });
  // Married surnames help find a woman already in the archive under her married name.
  const pool = await bySurnameKeys(inputs.flatMap((i) => [i.n.surname_key, i.n.maiden_key || '']));
  const xrefToId = new Map<string, string>();
  const now = new Date().toISOString();
  const toInsert: ArchivePerson[] = [];
  const toUpdate: { id: string; patch: Partial<ArchivePerson> }[] = [];
  const rowByXref = new Map<string, ArchivePerson>();
  for (const { xref, n } of inputs) {
    const m = n.full_name !== 'Unknown' ? bestMatch(n, pool) : null;
    if (m) {
      xrefToId.set(xref, m.id);
      const patch = merge(m, n);
      if (Object.keys(patch).length) toUpdate.push({ id: m.id, patch: { ...patch, updated_at: now } });
      rowByXref.set(xref, { ...m, ...patch });
    } else {
      const row: ArchivePerson = { id: id(), created_at: now, updated_at: now, ...n };
      toInsert.push(row);
      xrefToId.set(xref, row.id);
      rowByXref.set(xref, row);
    }
  }
  const links: { person_id: string; relative_id: string; kind: 'parent' | 'spouse'; detail: Record<string, unknown>; source: string }[] = [];
  for (const f of ged.families) {
    const h = f.husb && xrefToId.get(f.husb);
    const w = f.wife && xrefToId.get(f.wife);
    if (h && w && h !== w) {
      const [a, b] = [h, w].sort();
      links.push({ person_id: a, relative_id: b, kind: 'spouse', detail: f.marriage ? { marriage_date: f.marriage.date, marriage_place: f.marriage.place } : {}, source: `gedcom:${impId}` });
    }
    for (const c of f.children) {
      const cid = xrefToId.get(c);
      if (!cid) continue;
      for (const par of [h, w]) if (par && par !== cid) links.push({ person_id: par, relative_id: cid, kind: 'parent', detail: {}, source: `gedcom:${impId}` });
    }
  }
  const result: ImportResult = { id: impId, individuals: ged.individuals.length, families: ged.families.length, created: toInsert.length, merged: inputs.length - toInsert.length, source: ged.source, starters: inputs.slice(0, 10).map((i) => rowByXref.get(i.xref)!).filter(Boolean) };
  if (hasSupabase()) {
    for (let i = 0; i < toInsert.length; i += 500) check(await supa().from('people').insert(toInsert.slice(i, i + 500)));
    for (let i = 0; i < toUpdate.length; i += 20) {
      await Promise.all(toUpdate.slice(i, i + 20).map(async (u) => check(await supa().from('people').update(u.patch).eq('id', u.id))));
    }
    for (let i = 0; i < links.length; i += 1000) check(await supa().from('relationships').upsert(links.slice(i, i + 1000), { onConflict: 'person_id,relative_id,kind', ignoreDuplicates: true }));
    check(await supa().from('gedcom_imports').insert({ id: impId, visitor_id: visitorId, filename: filename || null, source: ged.source || null, individuals: result.individuals, families: result.families, created: result.created, merged: result.merged }));
  } else {
    const db = await local();
    db.people.push(...toInsert);
    for (const u of toUpdate) Object.assign(db.people.find((p) => p.id === u.id)!, u.patch);
    const have = new Set(db.rels.map((r) => `${r.person_id}|${r.relative_id}|${r.kind}`));
    for (const l of links) if (!have.has(`${l.person_id}|${l.relative_id}|${l.kind}`)) db.rels.push(l);
    db.imports.push({ ...result, starters: undefined, visitor_id: visitorId, filename, created_at: now });
    await saveLocal();
  }
  return result;
}
