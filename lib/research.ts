import { commonsPictures, findImages, googlePictures, isImage, openversePictures, storyPictures, storyWikis, yearIn } from './images';
import { researchNote, type Subject } from './subject';
import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { env, hasClaude } from './config';
import { geminiSearchUsd, TIERS, WEB_SEARCH_USD, type Tier } from './models';
import { geminiGenerate, withSearchNote } from './gemini';
import { isLiving, samePerson, type AnswerMeta, type Person } from './types';
import type { Candidate, Profile } from './blocks';
import { parseName, parseYears, fold } from './names';
import {
  ArchiveOff,
  relativesOf,
  saveResearch,
  toCandidate,
  yearsLabel,
  type ArchivePerson,
  type Media,
  type Story,
} from './archive';

// Researches each newly confirmed person in parallel: profile, stories with an interest
// grade, and every relative found. Our archive is used first (free); paid web research
// only runs for people we haven't researched recently.

const RESEARCH_SYSTEM = `You are a genealogist at Pastworthy.com researching ONE person with web search across public genealogy and historical sources (FamilySearch indexes, Find a Grave, WikiTree, Wikidata, Wikipedia, obituaries and newspaper archives, census, immigration and ship records, parish and civil registers, military rolls, local histories).

Goals, in order:
1. Confirm the person's facts: birth, marriage, death, burial, places lived, occupation, military service.
2. Find STORIES worth telling: migrations, wars, disasters, businesses, firsts, scandals, newspaper mentions, unusual jobs, famous connections, hardship and triumph. Each story: 2–4 vivid sentences grounded in a record.
3. Find EVERY relative, pushing BACKWARDS as far as records allow (parents, grandparents, great-grandparents and earlier), then spouses, siblings and children.
   PARENTS FIRST. Finding this person's father and mother is the most important result: without them the tree cannot grow backwards. Spend at least two searches on the parents before anything else. If the person is living or died recently, their parents are rarely in genealogy indexes, so look where living people's parents ARE named: obituaries of a parent or grandparent that list this person as a survivor (search: "survived by" + their name + their town; their surname + "obituary" + the towns they grew up in), their own website, blog, memoir or interviews where they talk about "my father" / "my mother" / "my dad" / "my mom", wedding and engagement announcements ("son of Mr. and Mrs. …"), and alumni or local newspaper stories. List each parent as a relative with "rel" father or mother even if you only have a name; say in "details" where the name came from. If you still cannot find them, say so plainly in the summary ("Parents not found in public sources") so the family knows to add them.
   MARRIAGES. If this person married more than once, say so in the summary and name each husband or wife in order, with years where a source gives them. List each spouse as a relative, and when the order is known put it in "relation" ("Second wife of X"). Do not research a spouse's own parents or earlier family unless that spouse is the mother or father of someone in the tree.
   PARENT BEFORE SPOUSE. When a relative is both the husband or wife of the person you are researching and the father or mother of someone already in the family tree, list them as that person's parent ("rel": "mother" or "father", "of": the child's name as it appears in the tree), not as a spouse. Do this only when a source says so, for example an obituary naming the children of that marriage.
   ONE PERSON, ONE CARD. If sources use different names for what is clearly the same person (same parents, same jobs, same dates), list them once, under the name used in the most recent source or on their own website, and never list the same person twice under two names.
   Then bring the family DOWN TO THE PRESENT DAY: children, grandchildren and great-grandchildren, including people who are living now. The best sources are obituaries (they list surviving children, grandchildren and their spouses and towns), wedding, birth and anniversary announcements, school, sports and local news stories, and other public records. This is a private family record compiled for the family, so include living relatives you find in public sources, with a short one-line bio (town, work, spouse) in "details". Never turn where someone lives or works into where they were born: give a birthplace only when a source states it, otherwise leave "birth_place" empty and write "lives in …" or "lived in …". For living people NEVER include street addresses, phone numbers, emails or other contact details, and nothing about health, finances or legal trouble: only their name, birth year, town, work and how they are related.
4. Make their history VISUAL — their story will be written once from what you find, so gather as many pictures as you can for "media" (aim for 8–12, the portrait first):
   - PHOTOS OF THIS PERSON come first. Spend at least one search only on pictures of them: their name with "photo", "portrait" or "obituary", and Find a Grave, FamilySearch, WikiTree, Wikimedia Commons, newspaper, yearbook, employer, club and funeral-home pages. Give every picture a source says shows THIS person (up to 4) with "kind": "portrait", before any other media, and say in the caption that it is them, roughly when, and where the picture comes from ("Frank D. Berry, about 1975, from his Los Altos Town Crier obituary"). The family will be asked to confirm each one, so never label a picture of someone else, a namesake or a generic scene as a portrait;
   - "portrait" means a photo OF THIS PERSON only. A photo of a relative (a son, grandson, wife…) is kind "lifestyle" and its caption must say who it shows and how they are related (e.g. "Their grandson Leslie Woodhouse in uniform, 1916"). Never present someone else's photo as theirs;
   - images of their records (census page, ship manifest, certificates, draft card, newspaper clipping);
   - historic MAPS of every place they lived and of the moves and journeys they made;
   - how they lived: period photos of their town, street, house type, farm, mine, ranch, factory, shop, school or church, clothing, tools and daily life in that place and time;
   - the events they lived through: wars, revolutions, migrations, disasters — battle maps, diagrams, illustrations, period photos;
   - their grave or memorial, and the ship or train they travelled on.
   Note anything showing courage, heroism, hardship — or wrongdoing — in the stories.

Never invent people, dates or events. Say "likely" or "records suggest" when unsure.

FICTIONAL CHARACTERS. The family may be building a tree for fun around a character from a book, film, show, game, comic, myth or legend (the "What we know" line will usually say "Fictional character"). Research them exactly as thoroughly, but from the work itself: its wikis, the author's or publisher's sites and Wikipedia. Set "fictional": true. The "records" are the published story (canon); when book and screen versions differ, follow the one named in what we know, or the books. Find every relative the story gives, parents first, as far back as the lore goes. Each relative's "details" starts with "Fictional character". Stories are the character's great moments, retold in your own words; never quote lines from the work. "confidence" is "verified" when the work states it outright, "likely" when strongly implied, "possible" for fan theory (label it as theory). Give dates in the story's own calendar when it has one. Return an empty "media" list and no "image" links: we look for credited pictures ourselves from "played_by" and "art_pages". Do not add reminders that the person is fictional to every story; the summary's first sentence says it once.
FAMOUS PEOPLE are researched like anyone else, from published biographies, records and reputable news. For a living famous person, use only what is publicly published.

Reply with ONLY a JSON object in a \`\`\`json fence:
{
  "summary": "3–5 sentence profile",
  "fictional": false, "public_figure": false,
  "played_by": [], "art_pages": [],
  "sex": "M" | "F" | "U",
  "birth_date": "", "birth_place": "", "death_date": "", "death_place": "", "burial_place": "", "occupation": "",
  "facts": [{"type": "Immigration", "date": "1889", "place": "Baltimore"}],
  "stories": [{"title": "Crossed the Atlantic at 19", "text": "…", "source": "https://…"}],
  "media": [{"url": "https://…direct image file", "kind": "portrait" | "record" | "newspaper" | "map" | "place" | "lifestyle" | "event" | "grave" | "ship" | "diagram", "caption": "max 15 words: what it shows, WHO is pictured, and the year", "page": "https://…page the image is on"}],
  "interest": 0-10,
  "relatives": [{
    "name": "Johann Becker", "years": "1868–1931",
    "rel": "father", "of": "<exact name of the person they are directly related to>",
    "confidence": "verified" | "likely" | "possible",
    "details": "max 45 words: where they lived and what identifies them",
    "birth_place": "", "source": "https://…",
    "hook": "one-line most interesting thing about them, or empty",
    "image": "https://…direct link to a portrait or photo of them, or empty",
    "interest": 0-10
  }],
  "sources": ["https://…"]
}

Rules for "media" and "image":
- "url" must be a DIRECT image file link you actually saw in a search result or page (for Wikimedia Commons use the upload.wikimedia.org link). Never build, guess or shorten an image URL; links are checked and broken ones are dropped.
- For every relative you mark "verified", try hard to give a portrait or photo in "image".

LENGTH. Write nothing before or after the JSON, and no notes between searches. Keep it compact so it is never cut off: at most 6 stories of 2–4 sentences each. Never drop a relative to save space.

Rules for "relatives":
- "rel" is always a DIRECT relationship — father, mother, husband, wife, son, daughter, brother, sister — to the person named in "of". "of" is either the person you are researching or another relative in this same list. Example: a paternal grandfather has "rel": "father", "of": "<the father's name>".
- "confidence": "verified" when two or more consistent records name this exact person in this family (or one strong primary record); "likely" when one record fits well; "possible" when plausible but uncertain.
- List EVERY relative you found, up to 40, oldest generation first. Never include anyone listed as already confirmed.
- Anyone your summary or stories name as family (a parent, spouse, sibling, child, in-law, grandparent…) MUST also appear in "relatives" — the family can only add people from that list, so never mention a relative only in the text.
- People the family marked "not our family" may have been a mistake: list one again only when this person's records clearly tie them to the family.

"interest" grade (0–10): 0–2 only vital records; 3–4 a few ordinary details; 5–6 at least one good story; 7–8 several strong stories (war, migration, enterprise, newspaper coverage); 9–10 remarkable — historic events, notable public role, extraordinary life.`;

export interface ResearchTarget {
  key: string; // stable id for the UI (pid)
  person: Person; // as confirmed in the chat
  archive: ArchivePerson; // the archive record (already upserted)
}

export interface ResearchResult {
  key: string;
  name: string;
  years?: string;
  generation: number;
  relation?: string;
  summary?: string;
  stories: Story[];
  media?: Media[];
  interest?: number;
  relatives: Candidate[];
  sources: string[];
  fromArchive: boolean;
  usage: { cost: number; searches: number; inTok: number; outTok: number; widget?: string };
  error?: string;
}

export type ResearchEvent =
  | { type: 'person'; key: string; name: string; state: 'archive' | 'searching' | 'done' | 'error'; text?: string; found?: number; stories?: number; interest?: number; people?: Candidate[] };

export const DIRECT: Record<string, number> = { father: -1, mother: -1, parent: -1, son: 1, daughter: 1, child: 1, husband: 0, wife: 0, spouse: 0, brother: 0, sister: 0, sibling: 0 };
const REL_NORM = (r?: string) => {
  const x = (r || '').toLowerCase().trim();
  if (x in DIRECT) return x;
  if (/grandfather|grandmother|grandparent/.test(x)) return x; // tolerated: generation guessed below
  return x;
};
function guessDelta(rel: string): number {
  if (rel in DIRECT) return DIRECT[rel];
  const greats = (rel.match(/great/g) || []).length;
  if (/grand(father|mother|parent)/.test(rel)) return -2 - greats;
  if (/grand(son|daughter|child)/.test(rel)) return 2 + greats;
  if (/uncle|aunt/.test(rel)) return -1;
  if (/nephew|niece/.test(rel)) return 1;
  return 0;
}

/** Fill generation + relation text for relatives, following "of" chains inside the list. */
export function placeRelatives(rels: Candidate[], researched: { name: string; pid: string; generation: number }, tree: Person[] = []): Candidate[] {
  // Everyone already in the tree is an anchor too, so "father of Francis" is placed above Francis.
  const gen = new Map<string, number>(tree.map((p) => [fold(p.name), p.generation ?? 0]));
  gen.set(fold(researched.name), researched.generation);
  const out = rels.map((r) => ({ ...r, rel: REL_NORM(r.rel) }));
  for (let pass = 0; pass < 6; pass++) {
    for (const r of out) {
      if (r.generation !== undefined && pass > 0) continue;
      const base = gen.get(fold(r.of || researched.name));
      if (base === undefined) continue;
      r.generation = base + guessDelta(r.rel || '');
      gen.set(fold(r.name), r.generation);
    }
  }
  for (const r of out) {
    if (r.generation === undefined) r.generation = researched.generation + guessDelta(r.rel || '');
    const ofName = r.of || researched.name;
    if (fold(ofName) === fold(researched.name)) r.of_pid = researched.pid;
    r.of = ofName;
    const relLabel = r.rel ? r.rel.charAt(0).toUpperCase() + r.rel.slice(1) : 'Relative';
    r.relation = `${relLabel} of ${ofName}`;
  }
  return out;
}

function parseJson(text: string): any {
  const m = text.match(/```json\s*([\s\S]*?)```/) || text.match(/(\{[\s\S]*\})/);
  if (m) {
    try {
      return JSON.parse(m[1]);
    } catch {
      try {
        return JSON.parse(m[1].replace(/,\s*([}\]])/g, '$1'));
      } catch {
        /* fall through to the salvage below */
      }
    }
  }
  return salvageJson(text);
}

/** An answer cut off mid-way still holds most of what was found: keep everything up to the last
 *  complete item and close the brackets that were left open. */
export function salvageJson(text: string): any {
  const start = text.indexOf('{');
  if (start < 0) return null;
  const s = text.slice(start).replace(/```\s*$/, '');
  // Every position just after a closing } or ] (outside strings), with the brackets still open there.
  const cuts: { at: number; open: string }[] = [];
  const stack: string[] = [];
  let str = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (str) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') str = false;
      continue;
    }
    if (ch === '"') str = true;
    else if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') {
      stack.pop();
      cuts.push({ at: i + 1, open: stack.join('') });
    }
  }
  for (const c of cuts.reverse().slice(0, 40)) {
    const closers = c.open.split('').reverse().map((b) => (b === '{' ? '}' : ']')).join('');
    try {
      const j = JSON.parse(s.slice(0, c.at) + closers);
      if (j && typeof j === 'object' && !Array.isArray(j)) return j;
    } catch {
      /* try an earlier cut */
    }
  }
  return null;
}

/**
 * One person's research. Gemini gets at most 110s (no retry); if it's slow or fails, the person is
 * researched with Claude Haiku instead — so a round always finishes (and saves) well inside the
 * 5-minute request limit.
 */
async function callModel(tier: Tier, system: string, user: string, onSearch: (q: string) => void) {
  if (TIERS[tier].provider !== 'google') return callClaude(tier, system, user, onSearch);
  try {
    return await callGemini(tier, system, user, onSearch);
  } catch (e) {
    if (!hasClaude()) throw e;
    console.error('gemini research failed, using Haiku', e);
    onSearch('Switching researcher…');
    return callClaude('cheap', system, user, onSearch);
  }
}

async function callGemini(tier: Tier, system: string, user: string, onSearch: (q: string) => void) {
  const t = TIERS[tier];
  const { text, usage: u } = await geminiGenerate({ model: t.model, system: withSearchNote(system, !!t.search), search: !!t.search, contents: [{ role: 'user', parts: [{ text: user }] }], maxTokens: 16000, timeoutMs: 110_000, retries: 0 });
  u.queries.forEach(onSearch);
  const cost = (u.inTok * t.inPerM + u.outTok * t.outPerM) / 1e6 + geminiSearchUsd(t.model, u.queries.length);
  return { text, usage: { cost, searches: u.queries.length, inTok: u.inTok, outTok: u.outTok, widget: u.widget } };
}

async function callClaude(tier: Tier, system: string, user: string, onSearch: (q: string) => void) {
  const t = TIERS[tier];
  const client = new Anthropic({ apiKey: env.anthropicKey, timeout: 150_000, maxRetries: 1 });
  const messages: Anthropic.Messages.MessageParam[] = [{ role: 'user', content: user }];
  const usage = { cost: 0, searches: 0, inTok: 0, outTok: 0 };
  let text = '';
  let before = '';
  let finished = false;
  for (let turn = 0; turn < 5; turn++) {
    const stream = client.messages.stream({
      model: t.model,
      max_tokens: 16000,
      system,
      messages,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 8 } as any],
    });
    stream.on('contentBlock', (b: any) => {
      if (b.type === 'server_tool_use' && b.input?.query) onSearch(String(b.input.query));
    });
    const msg = await stream.finalMessage();
    const u: any = msg.usage || {};
    const inT = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    const s = u.server_tool_use?.web_search_requests || 0;
    usage.inTok += inT;
    usage.outTok += u.output_tokens || 0;
    usage.searches += s;
    usage.cost += (inT * t.inPerM + (u.output_tokens || 0) * t.outPerM) / 1e6 + s * WEB_SEARCH_USD;
    text += msg.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
    if (msg.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: msg.content as any });
      continue;
    }
    // Cut off, or no usable answer: ask once for just the result (no new searches).
    if (!finished && (msg.stop_reason === 'max_tokens' || !/```json[\s\S]*```/.test(text)) && msg.content.length) {
      finished = true;
      console.warn('research answer incomplete — asking for the JSON only', msg.stop_reason);
      messages.push({ role: 'assistant', content: msg.content as any });
      messages.push({ role: 'user', content: 'Your answer was cut off before the JSON was complete. Do not search again. From what you already found, reply now with ONLY the complete JSON object in a ```json fence. Be compact: at most 5 stories of 2–3 sentences each, and every relative you found.' });
      before = text;
      text = '';
      continue;
    }
    break;
  }
  // If the second try gave nothing usable, keep the first (the salvage may still read it).
  if (finished && !/\{[\s\S]*\}/.test(text)) text = before;
  return { text, usage };
}

/** The people found for one person, sent to the page the moment their search finishes. */
const preview = (list: Candidate[]): Candidate[] =>
  list.slice(0, 40).map(({ name, years, relation, details, image, confidence }) => ({ name, years, relation, details, image, confidence }));

const PHASES: [number, string][] = [
  [0, 'Opening the records'],
  [6, 'Checking birth, marriage and baptism records'],
  [14, 'Looking for parents, brothers and sisters'],
  [22, 'Searching census and immigration lists'],
  [30, 'Looking for a spouse and children'],
  [38, 'Finding photos, maps and documents'],
  [48, 'Reading obituaries and newspapers'],
  [58, 'Writing their story'],
  [75, 'Cross-checking dates and places'],
  [90, 'Following a few more leads'],
  [105, 'Some archives are slow today — still searching'],
  [125, 'Trying a second source to be sure'],
  [150, 'Wrapping up what we found'],
];

// Older archive entries (from before found relatives were saved) are reused only if they already
// link to a parent and at least this many relatives.
const FRESH_MIN_RELATIVES = 3;

const MEDIA_KINDS = new Set(['portrait', 'record', 'newspaper', 'map', 'place', 'lifestyle', 'event', 'grave', 'ship', 'diagram']);

/** True when the link really returns an image (drops broken or made-up links). */
async function liveMedia(raw: unknown): Promise<Media[]> {
  const list: Media[] = (Array.isArray(raw) ? raw : [])
    .filter((m: any) => m && typeof m.url === 'string')
    .slice(0, 16)
    .map((m: any) => ({
      url: String(m.url).trim(),
      kind: MEDIA_KINDS.has(m.kind) ? m.kind : 'place',
      caption: m.caption ? String(m.caption).slice(0, 140) : undefined,
      page: typeof m.page === 'string' && /^https?:\/\//.test(m.page) ? m.page : undefined,
    }));
  const seen = new Set<string>();
  const unique = list.filter((m) => !seen.has(m.url) && seen.add(m.url));
  const ok = await Promise.all(unique.map((m) => isImage(m.url)));
  return unique.filter((_, i) => ok[i]).sort((a, b) => Number(b.kind === 'portrait') - Number(a.kind === 'portrait'));
}

async function researchOne(
  target: ResearchTarget,
  ctx: { tree: Person[]; rejected: string[]; tier: Tier; subject?: Subject },
  emit: (e: ResearchEvent) => void,
): Promise<ResearchResult> {
  const { person, archive } = target;
  // The family's name for this person is the one used everywhere they see it; the records' name is for searching.
  const shown = person.name || archive.full_name;
  const otherNames = [...new Set([archive.full_name, ...(person.aka || [])])].filter((n) => n && n.toLowerCase() !== shown.toLowerCase());
  const generation = person.generation ?? 0;
  const base: ResearchResult = {
    key: target.key,
    name: shown,
    years: person.years || yearsLabel(archive),
    generation,
    relation: person.relation,
    stories: [],
    relatives: [],
    sources: [],
    fromArchive: false,
    usage: { cost: 0, searches: 0, inTok: 0, outTok: 0 },
  };
  // 1) Free: what the archive already knows.
  let known: Candidate[] = [];
  try {
    known = (await relativesOf(archive.id)).map(({ rel, person: p }) =>
      toCandidate(p, { rel, of: shown, of_pid: archive.id, relation: `${rel[0].toUpperCase()}${rel.slice(1)} of ${shown}`, generation: generation + (DIRECT[rel] ?? 0) }),
    );
  } catch (e) {
    if (!(e instanceof ArchiveOff)) console.error('archive relatives failed', e);
  }
  const knowsParents = known.some((k) => ['father', 'mother', 'parent'].includes(k.rel || ''));
  // Once someone has been properly researched, everything found is in the archive — reuse it
  // (no AI cost, instant). People researched before relatives were saved get one more search.
  const saved = Array.isArray(archive.relatives_found) ? archive.relatives_found : [];
  // Facts the family corrected call for a new search with the right facts.
  const fresh = !person.corrected && !person.again && !!archive.researched_at && (saved.length > 0 || (archive.story_count > 0 && knowsParents && known.length >= FRESH_MIN_RELATIVES));
  if (fresh) {
    const keyOf = (n?: unknown, y?: unknown) => `${fold(String(n || ''))}|${parseYears(typeof y === 'string' ? y : undefined).birth || ''}`;
    const have = new Set([...known.map((k) => keyOf(k.name, k.years)), ...ctx.tree.map((p) => keyOf(p.name, p.years))]);
    const fromSaved = placeRelatives(
      saved
        .filter((r: any) => r?.name && !have.has(keyOf(r.name, r.years)))
        .map((r: any) => ({ ...r, generation: undefined, relation: undefined, of_pid: undefined }) as Candidate),
      { name: shown, pid: archive.id, generation },
      ctx.tree,
    );
    const all = [...known, ...fromSaved];
    emit({ type: 'person', key: target.key, name: shown, state: 'done', text: `${all.length} ${all.length === 1 ? 'relative' : 'relatives'} found`, found: all.length, stories: archive.story_count, interest: archive.interest ?? undefined, people: preview(all) });
    return { ...base, summary: archive.summary || undefined, stories: archive.stories, media: archive.media || [], interest: archive.interest ?? undefined, relatives: all, sources: archive.sources, fromArchive: true };
  }
  if (known.length) emit({ type: 'person', key: target.key, name: shown, state: 'archive', text: `${known.length} relatives found so far — looking for more`, found: known.length });

  // 2) Paid: web research.
  emit({ type: 'person', key: target.key, name: shown, state: 'searching', text: 'Opening the records…' });
  const ctxLines = [
    ctx.subject ? researchNote(ctx.subject) : '',
    `Research this person: ${shown}${base.years ? ` (${base.years})` : ''}${person.relation ? ` — ${person.relation}` : ''}.`,
    otherNames.length ? `Records may list them under other names: ${otherNames.join('; ')}. Search under every one of these names, but they are ONE person: write about them and refer to them only as ${shown}, never list any of those names as a separate relative, and do not mention the other names in the summary or stories.` : '',
    person.details ? `What we know: ${person.details}` : '',
    person.corrected ? `CORRECTED BY THE FAMILY (treat as true; these override any record that disagrees, and use them to find the right parents and relatives): ${person.corrected}` : '',
    person.corrected ? '' : [archive.birth_place && `Born: ${archive.birth_date || ''} ${archive.birth_place}`, archive.death_place && `Died: ${archive.death_date || ''} ${archive.death_place}`, archive.occupation && `Occupation: ${archive.occupation}`].filter(Boolean).join('. '),
    archive.sources.length ? `Known records: ${archive.sources.slice(0, 6).join(' ; ')}` : '',
    ctx.tree.length ? `Already confirmed in this family (never list as relatives):\n${ctx.tree.map((p) => `- ${p.name}${p.aka?.length ? ` [the same person as "${p.aka.join('", "')}" in some records: always use ${p.name}, never list them separately]` : ''}${p.years ? ` (${p.years})` : ''}${p.relation ? ` — ${p.relation}` : ''}`).join('\n')}` : '',
    known.length ? `Already in our archive as relatives (don't list again): ${known.map((k) => k.name).join('; ')}` : '',
    ctx.rejected.length ? `Marked "not our family" by the family (list again only if records clearly tie them to this family): ${ctx.rejected.join('; ')}` : '',
  ].filter(Boolean).join('\n\n');
  // Keep each card moving: every 4s show what's being checked and how long it's been, so a
  // model that only reports its searches at the end (Gemini) never looks stuck.
  const started = Date.now();
  let lastQuery = '';
  let lastQueryAt = 0;
  const say = (text: string) => emit({ type: 'person', key: target.key, name: shown, state: 'searching', text });
  const secs = () => Math.round((Date.now() - started) / 1000);
  const beat = setInterval(() => {
    const t = secs();
    if (lastQuery && Date.now() - lastQueryAt < 4000) return;
    const phase = PHASES.filter(([at]) => t >= at).pop()![1];
    say(`${phase} · ${t}s`);
  }, 4000);
  try {
    const { text, usage } = await callModel(ctx.tier, RESEARCH_SYSTEM, ctxLines, (q) => {
      lastQuery = q;
      lastQueryAt = Date.now();
      say(`Searching “${q}” · ${secs()}s`);
    });
    clearInterval(beat);
    say(`Checking pictures and links · ${secs()}s`);
    const j = parseJson(text) || {};
    const stories: Story[] = (Array.isArray(j.stories) ? j.stories : []).filter((s: any) => s?.text).slice(0, 10).map((s: any) => ({ title: String(s.title || '').slice(0, 120), text: String(s.text).slice(0, 900), source: typeof s.source === 'string' ? s.source : undefined }));
    const interest = Number.isFinite(Number(j.interest)) ? Math.max(0, Math.min(10, Math.round(Number(j.interest)))) : undefined;
    const rawRels: Candidate[] = (Array.isArray(j.relatives) ? j.relatives : []).filter((r: any) => r?.name).slice(0, 40).map((r: any) => ({
      name: String(r.name).slice(0, 120),
      years: r.years ? String(r.years).slice(0, 40) : undefined,
      rel: r.rel ? String(r.rel) : undefined,
      of: r.of ? String(r.of) : undefined,
      confidence: ['verified', 'likely', 'possible'].includes(r.confidence) ? r.confidence : 'possible',
      details: r.details ? String(r.details).slice(0, 400) : undefined,
      birth_place: r.birth_place || undefined,
      source: typeof r.source === 'string' && /^https?:\/\//.test(r.source) ? r.source : undefined,
      hook: r.hook ? String(r.hook).slice(0, 160) : undefined,
      interest: Number.isFinite(Number(r.interest)) ? Math.max(0, Math.min(10, Math.round(Number(r.interest)))) : undefined,
      image: typeof r.image === 'string' && /^https:\/\//.test(r.image) ? r.image.trim() : undefined,
    }));
    // Check every picture link in parallel; keep only the ones that load.
    emit({ type: 'person', key: target.key, name: shown, state: 'searching', text: 'Looking for photographs…' });
    const [fromModel, relOk] = await Promise.all([liveMedia(j.media), Promise.all(rawRels.map((r) => (r.image ? isImage(r.image) : Promise.resolve(false))))]);
    // The model reads text and rarely sees picture links, so pictures are looked for directly:
    // on the pages it cited, and in Wikimedia Commons for the places this person lived.
    const sourcePages = [...new Set([...(Array.isArray(j.sources) ? j.sources : []), ...(Array.isArray(j.stories) ? j.stories.map((x: any) => x?.source) : [])].filter((x: unknown): x is string => typeof x === 'string'))];
    const fictional = j.fictional === true || ctx.subject?.kind === 'fiction';
    const famous = !fictional && (j.public_figure === true || (ctx.subject?.kind === 'celebrity' && generation === 0));
    const first = shown.split(/\s+/)[0], last = shown.split(/\s+/).slice(-1)[0];
    let hunted: Media[] = [];
    if (fictional) {
      // A character from a story: the actors who played them (openly licensed photographs, credited), artwork of the
      // character, and pictures from the pages the research pointed to. Each one is offered for approval with its credit.
      fromModel.length = 0;
      rawRels.forEach((r) => (r.image = undefined));
      const cast = (Array.isArray(j.played_by) ? j.played_by : []).filter((c: any) => typeof c?.actor === 'string' && c.actor.trim().length > 3).slice(0, 5) as { actor: string; production?: string; year?: string }[];
      const pages = [...(Array.isArray(j.art_pages) ? j.art_pages : []), ...sourcePages].filter((x: unknown): x is string => typeof x === 'string');
      const [actors, art] = await Promise.all([
        Promise.all(cast.map((c) => commonsPictures(c.actor, c.actor.trim().split(/\s+/).slice(-1), { kind: 'lifestyle', limit: 1, caption: (_t, y) => `${c.actor}, who played ${shown}${c.production ? ` in ${c.production}` : ''}${c.year ? ` (${c.year})` : ''}${y ? `, photographed in ${y}` : ''}` }))).then((x) => x.flat()),
        storyPictures(shown, [shown, ...otherNames], pages, storyWikis(pages), ctx.subject?.work || ''),
      ]).catch((e) => (console.error('fiction pictures failed', e), [[], []] as Media[][]));
      hunted = [...art, ...actors];
      if (cast.length) (j.stories = Array.isArray(j.stories) ? j.stories : []).push({ title: 'Who has played them', text: cast.map((c) => `${c.actor}${c.production ? ` in ${c.production}` : ''}${c.year ? ` (${c.year})` : ''}`).join('; ') + '.' });
    } else {
      hunted = await findImages({
        names: [shown, ...otherNames],
        year: yearIn(person.years || yearsLabel(archive)),
        places: [j.birth_place, person.birth_place, j.death_place, ...(Array.isArray(j.facts) ? j.facts.map((f: any) => f?.place) : [])],
        // No hunting for photographs of living people on other sites: only period pictures of their places.
        sources: isLiving({ ...person, years: person.years || yearsLabel(archive) }) ? [] : sourcePages,
        have: fromModel,
      }).catch((e) => (console.error('image hunt failed', e), [] as Media[]));
      // A public figure: openly licensed, credited photographs of them.
      if (famous) {
        const mine = [
          ...(await commonsPictures(shown, [first, last], { kind: 'portrait', limit: 3, caption: (_t, y) => `${shown}${y ? `, ${y}` : ''}` })),
          ...(await openversePictures(shown, [first, last], { kind: 'portrait', limit: 2, caption: () => shown })),
        ];
        // Still short: ask Google for the best pages about them.
        if (mine.length + hunted.length < 2) mine.push(...(await googlePictures(shown, 'the public figure', [shown, ...otherNames])));
        hunted = [...mine, ...hunted].filter((m, i, l) => l.findIndex((x) => x.url === m.url) === i);
      }
    }
    const media = [...fromModel, ...hunted].sort((a, b) => Number(b.kind === 'portrait') - Number(a.kind === 'portrait')).slice(0, 12);
    console.log('pictures', shown, { fromModel: fromModel.length, hunted: hunted.length, pages: sourcePages.length });
    rawRels.forEach((r, i) => { if (!relOk[i]) r.image = undefined; });
    const relatives = placeRelatives(rawRels, { name: shown, pid: archive.id, generation }, ctx.tree);
    const sources: string[] = (Array.isArray(j.sources) ? j.sources : []).filter((x: unknown) => typeof x === 'string').slice(0, 30);
    // No readable answer at all: that is a failed search, not "nothing found". It isn't saved or counted.
    if (!j.summary && !stories.length && !rawRels.length) {
      console.error('research returned nothing readable', archive.full_name, text.length, text.slice(-200));
      emit({ type: 'person', key: target.key, name: shown, state: known.length ? 'done' : 'error', text: known.length ? 'Archive results only' : 'This search was cut short. Tap Search again.' });
      return { ...base, relatives: known, fromArchive: known.length > 0, error: 'empty', usage };
    }
    try {
      await saveResearch(archive.id, {
        // Answers from a model with no web search don't count as "researched": a real search still runs next time.
        ...(TIERS[ctx.tier].provider === 'google' && !TIERS[ctx.tier].search ? { noStamp: true } : {}),
        full_name: archive.full_name,
        summary: j.summary || null,
        sex: j.sex === 'M' || j.sex === 'F' ? j.sex : undefined,
        birth_date: j.birth_date || null,
        birth_place: j.birth_place || null,
        death_date: j.death_date || null,
        death_place: j.death_place || null,
        burial_place: j.burial_place || null,
        occupation: j.occupation || null,
        facts: Array.isArray(j.facts) ? j.facts.slice(0, 30) : [],
        stories,
        media,
        // Every relative found, so the next family gets them free.
        relatives_found: relatives.map(({ name, years, rel, of, details, confidence, hook, interest: ri, image, source }) => ({ name, years, rel, of, details, confidence, hook, interest: ri, image, source })),
        interest: interest ?? null,
        sources: [...sources, ...stories.map((s) => s.source).filter(Boolean) as string[]],
      });
    } catch (e) {
      if (!(e instanceof ArchiveOff)) console.error('save research failed', e);
    }
    // Archive relatives win on identity (they have ids); AI fills in the rest.
    const seen = new Set(known.map((k) => `${fold(k.name)}|${parseYears(k.years).birth || ''}`));
    const merged = [...known, ...relatives.filter((r) => !seen.has(`${fold(r.name)}|${parseYears(r.years).birth || ''}`))];
    emit({ type: 'person', key: target.key, name: shown, state: 'done', text: `${merged.length} ${merged.length === 1 ? 'relative' : 'relatives'} found`, found: merged.length, stories: stories.length, interest, people: preview(merged) });
    return { ...base, summary: j.summary, stories, media, interest, relatives: merged, sources, usage };
  } catch (e: any) {
    clearInterval(beat);
    console.error('research failed', archive.full_name, e);
    emit({ type: 'person', key: target.key, name: shown, state: known.length ? 'done' : 'error', text: known.length ? 'Archive results only' : 'The records didn’t answer — try again later' });
    return { ...base, relatives: known, fromArchive: known.length > 0, error: String(e?.message || e) };
  }
}

/** Research many people at once (limited concurrency). */
export async function researchPeople(
  targets: ResearchTarget[],
  ctx: { tree: Person[]; rejected: string[]; tier: Tier; subject?: Subject },
  emit: (e: ResearchEvent) => void,
  concurrency = 8,
): Promise<ResearchResult[]> {
  if (!hasClaude()) return demoResearch(targets, emit);
  const results: ResearchResult[] = new Array(targets.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, targets.length) }, async () => {
      while (next < targets.length) {
        const i = next++;
        results[i] = await researchOne(targets[i], ctx, emit);
      }
    }),
  );
  return results;
}

/** Turns research results into the chat answer (Markdown + cards + profiles for the preview). */
export function composeAnswer(results: ResearchResult[], tree: Person[], rejected: string[], carry: Candidate[] = []): string {
  const inTree = new Set(tree.flatMap((p) => [p.pid, `${fold(p.name)}|${parseYears(p.years).birth || ''}`, fold(p.name)].filter(Boolean) as string[]));
  const rej = new Set(rejected.map(fold));
  const seen = new Set<string>();
  const cards: Candidate[] = [];
  for (const r of results) {
    for (const c of r.relatives) {
      const key = `${fold(c.name)}|${parseYears(c.years).birth || ''}`;
      if ((c.pid && inTree.has(c.pid)) || inTree.has(key) || (!parseYears(c.years).birth && inTree.has(fold(c.name))) || seen.has(key)) continue;
      seen.add(key);
      // Found again after being marked "not our family": show it (pre-marked ✕) so the family can reconsider.
      cards.push(rej.has(fold(c.name)) ? { ...c, rejected: true } : c);
    }
  }
  // The same person never shows twice: drop cards matching someone in the tree, and fold the
  // weaker of two matching cards into the fuller one.
  const info = (c: Candidate) => (c.details?.length || 0) + (c.years ? 20 : 0) + (c.image ? 10 : 0) + (c.confidence === 'verified' ? 15 : 0);
  for (let i = cards.length - 1; i >= 0; i--) {
    if (tree.some((p) => samePerson(p, cards[i]))) {
      cards.splice(i, 1);
      continue;
    }
    const j = cards.findIndex((c, k) => k < i && samePerson(c, cards[i]));
    if (j >= 0) {
      const [strong, weak] = info(cards[j]) >= info(cards[i]) ? [cards[j], cards[i]] : [cards[i], cards[j]];
      cards[j] = { ...weak, ...Object.fromEntries(Object.entries(strong).filter(([, v]) => v !== undefined && v !== '')) } as Candidate;
      cards.splice(i, 1);
    }
  }
  // People from the last list the family didn't decide on stay in the list.
  for (const c of carry) {
    const key = `${fold(c.name)}|${parseYears(c.years).birth || ''}`;
    if ((c.pid && inTree.has(c.pid)) || inTree.has(key) || rej.has(fold(c.name)) || seen.has(key)) continue;
    seen.add(key);
    cards.push({ ...c, earlier: true });
  }
  cards.sort((a, b) => (a.generation ?? 0) - (b.generation ?? 0));
  const top = cards.slice(0, 60);
  // Finding phase: only who was searched and how many relatives turned up. Stories, facts and
  // pictures are saved (profiles block) and shown when the family taps "Generate the stories".
  const parts: string[] = [];
  parts.push(`## Searched ${results.length} ${results.length === 1 ? 'person' : 'people'} · ${top.length} new ${top.length === 1 ? 'relative' : 'relatives'} found`);
  parts.push(
    results
      .map((r) => {
        const n = r.relatives.length;
        const note = r.error && !n ? 'this search was cut short, and it was not counted' : `${n} ${n === 1 ? 'relative' : 'relatives'} found${r.fromArchive ? ' · from our archive' : ''}`;
        return `- **${r.name}**${r.years ? ` (${r.years})` : ''} — ${note}`;
      })
      .join('\n'),
  );
  if (top.length) parts.push('```candidates\n' + JSON.stringify(top) + '\n```');
  else if (results.some((r) => r.error && !r.relatives.length)) parts.push('That search didn’t finish, so it wasn’t counted. Tap **Search again** to run it once more.');
  else parts.push('I didn’t find any new relatives this round. A maiden name, a town, or an immigration year would help me dig further back — or, if that’s everyone, tap **Generate the stories**.');
  // A search that failed outright leaves no (empty) profile behind.
  const profiles: Profile[] = results.filter((r) => !(r.error && !r.relatives.length && !r.stories.length)).map((r) => ({
    name: r.name,
    pid: r.key,
    years: r.years,
    relation: r.relation,
    generation: r.generation,
    interest: r.interest,
    summary: r.summary,
    stories: r.stories,
    media: r.media?.slice(0, 12),
    sources: r.sources.filter((s) => /^https?:\/\//.test(s)).slice(0, 12),
  }));
  parts.push('```profiles\n' + JSON.stringify(profiles) + '\n```');
  return parts.join('\n\n');
}

/** "Generate the stories": every story, fact and picture found, oldest generation first (free, no AI). */
export function composeStories(profiles: Profile[], tree: Person[], written: Map<string, string> = new Map()): string {
  const fold2 = (s: string) => fold(s);
  const inTree = new Map(tree.map((p) => [fold2(p.name), p]));
  const people = profiles
    .filter((p) => inTree.has(fold2(p.name)) || !tree.length)
    .map((p) => ({ ...p, generation: inTree.get(fold2(p.name))?.generation ?? p.generation ?? 0, relation: inTree.get(fold2(p.name))?.relation || p.relation }))
    .sort((a, b) => (a.generation ?? 0) - (b.generation ?? 0) || (b.interest ?? 0) - (a.interest ?? 0));
  const storyCount = people.reduce((n, p) => n + p.stories.length, 0);
  const parts: string[] = [`## Your family’s stories · ${people.length} ${people.length === 1 ? 'person' : 'people'} · ${storyCount} ${storyCount === 1 ? 'story' : 'stories'}`];
  for (const p of people) {
    parts.push(`### ${p.name}${p.years ? ` (${p.years})` : ''}${p.relation ? ` — ${p.relation}` : ''}`);
    const story = written.get(fold2(p.name));
    if (story) {
      parts.push(story);
      continue;
    }
    if (p.summary) parts.push(p.summary);
    if (p.media?.length) parts.push(p.media.slice(0, 8).map((m) => `[![${(m.caption || m.kind).replace(/[\[\]]/g, '')}](${m.url})](${m.page || m.url})`).join(' '));
    for (const s of p.stories.slice(0, 6)) parts.push(`- **${s.title}** — ${s.text}${s.source ? ` ([record](${s.source}))` : ''}`);
    if (!p.summary && !p.stories.length) parts.push('_No stories found for them yet._');
  }
  parts.push('```profiles\n' + JSON.stringify(people) + '\n```');
  const srcs = [...new Set(people.flatMap((p) => p.sources || []))].slice(0, 40);
  if (srcs.length) parts.push('### Sources\n' + srcs.map((s) => `- <${s}>`).join('\n'));
  return parts.join('\n\n');
}

export function totalMeta(results: ResearchResult[], tier: Tier, started: number): AnswerMeta {
  const t = TIERS[tier];
  const u = results.reduce((a, r) => ({ cost: a.cost + r.usage.cost, searches: a.searches + r.usage.searches, inTok: a.inTok + r.usage.inTok, outTok: a.outTok + r.usage.outTok }), { cost: 0, searches: 0, inTok: 0, outTok: 0 });
  const searchWidget = results.find((r) => r.usage.widget)?.usage.widget;
  return { tier: t.tier, model: t.model, modelName: t.name, cost: Math.round(u.cost * 10000) / 10000, searches: u.searches, seconds: Math.round((Date.now() - started) / 100) / 10, inputTokens: u.inTok, outputTokens: u.outTok, ...(searchWidget ? { searchWidget } : {}) };
}

// ---------------------------------------------------------------- demo (no API key)
async function demoResearch(targets: ResearchTarget[], emit: (e: ResearchEvent) => void): Promise<ResearchResult[]> {
  const FIRST_M = ['Johann', 'Wilhelm', 'August', 'Heinrich', 'Karl', 'Friedrich', 'Georg', 'Otto'];
  const FIRST_F = ['Anna', 'Maria', 'Elisabeth', 'Katharina', 'Margaretha', 'Sophie', 'Louise', 'Emma'];
  return Promise.all(
    targets.map(async (t, i) => {
      const name = t.person.name || t.archive.full_name;
      const n = parseName(name);
      const by = t.archive.birth_year || parseYears(t.person.years).birth || 1920;
      const g = t.person.generation ?? 0;
      emit({ type: 'person', key: t.key, name, state: 'searching', text: `Searching “${name} ${by} census”` });
      await new Promise((r) => setTimeout(r, 600 + i * 250));
      emit({ type: 'person', key: t.key, name, state: 'searching', text: `Searching “${n.surname} obituary ${by + 60}”` });
      await new Promise((r) => setTimeout(r, 600));
      const h = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
      const fa = `${FIRST_M[h % 8]} ${n.surname}`;
      const mo = `${FIRST_F[(h + 3) % 8]} (${['Schmidt', 'Weber', 'Fischer', 'Wagner'][h % 4]}) ${n.surname}`;
      const stories: Story[] = [
        { title: `${n.given.split(' ')[0]} crossed an ocean`, text: `Records suggest ${name} arrived through Baltimore aboard a steamship and settled among other families from the same village. (Demo story.)` },
        ...(h % 2 ? [{ title: 'A newspaper mention', text: `A local paper noted ${n.given.split(' ')[0]} for helping neighbours after a flood. (Demo story.)` }] : []),
      ];
      const relatives = placeRelatives(
        [
          { name: fa, years: `${by - 28}–${by + 40}`, rel: 'father', of: name, confidence: 'verified', details: 'Farmer, later a brewer in Hamilton, Ohio. (Demo.)', hook: 'Emigrated alone at 17', interest: 7 },
          { name: mo, years: `${by - 25}–${by + 50}`, rel: 'mother', of: name, confidence: 'likely', details: 'Born in Hesse; married 1890. (Demo.)', interest: 4 },
          { name: `${FIRST_M[(h + 5) % 8]} ${n.surname}`, years: `${by - 58}–${by}`, rel: 'father', of: fa, confidence: 'possible', details: 'Listed in a village register. (Demo.)', interest: 3 },
        ],
        { name, pid: t.archive.id, generation: g },
      );
      try {
        await saveResearch(t.archive.id, { full_name: name, summary: `${name} lived a full life in Ohio. (Demo profile.)`, stories, interest: 5 + (h % 4), relatives_found: relatives.map(({ name: rn, years, rel, of, details, confidence }) => ({ name: rn, years, rel, of, details, confidence })) });
      } catch {}
      emit({ type: 'person', key: t.key, name, state: 'done', text: `${relatives.length} relatives found`, found: relatives.length, stories: stories.length, interest: 5 + (h % 4), people: preview(relatives) });
      return {
        key: t.key, name, years: t.person.years, generation: g, relation: t.person.relation, summary: `${name} lived a full life in Ohio. (Demo profile.)`,
        stories, interest: 5 + (h % 4), relatives, sources: [], fromArchive: false, usage: { cost: 0, searches: 0, inTok: 0, outTok: 0 },
      } as ResearchResult;
    }),
  );
}
