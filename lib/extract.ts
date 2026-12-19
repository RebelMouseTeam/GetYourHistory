import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import crypto from 'crypto';
import { env, hasClaude } from './config';
import { TIERS, type Tier } from './models';
import { geminiGenerate } from './gemini';
import type { Candidate } from './blocks';
import type { Person } from './types';
import { placeRelatives } from './research';
import type { Story } from './archive';

// Reads an uploaded photo, scan, PDF or picture of a family tree and pulls out every
// person, date, place, relationship and story. Results come back as chat cards to confirm.

const EXTRACT_SYSTEM = `You are an expert genealogist and archivist at GetYourHistory.com. A family member has uploaded a file: it may be a photo of people, the back of a photo with handwriting, a birth/marriage/death certificate, a census page, a ship manifest, an obituary or newspaper clipping, a letter, a family Bible page, a hand-drawn or printed family tree, or a screenshot from a genealogy site.

Read EVERYTHING in it — printed text, handwriting, captions, stamps, dates, places — and extract every person and fact you can. Be careful with old handwriting; mark uncertain readings with "(?)". Never invent anything that isn't in the file.

Reply with ONLY a JSON object in a \`\`\`json fence:
{
  "kind": "family tree" | "photo" | "certificate" | "census" | "ship manifest" | "obituary" | "newspaper" | "letter" | "document" | "other",
  "title": "short description, e.g. 'Marriage certificate, Hamilton County, 1946'",
  "summary": "2–4 sentences: what this is and what it tells us about the family",
  "date": "date of the item if known",
  "people": [{
    "name": "full name as written (maiden name in parentheses if known)",
    "years": "1920–1990 / b. 1920 / c. 1925",
    "rel": "father | mother | husband | wife | son | daughter | brother | sister",
    "of": "exact name of another person in this list they are directly related to",
    "details": "max 45 words: places, dates, occupation, what the file says about them",
    "birth_place": "",
    "confidence": "verified" | "likely" | "possible",
    "hook": "one-line most interesting thing in the file about them, or empty"
  }],
  "stories": [{"title": "…", "text": "2–4 sentences grounded in the file", "person": "name"}]
}

Rules:
- List the most central person FIRST (the subject of the certificate, the bride and groom, the root of the tree), without "rel"/"of".
- For everyone else, "rel" is always a DIRECT relationship to the person named in "of" (for a grandfather: "rel": "father", "of": the parent's name). Leave "rel" empty if the file doesn't show how they're related.
- "confidence": "verified" for clearly printed official records, "likely" for clear handwriting or captions, "possible" for hard-to-read or guessed readings.
- A photo with no names: describe it in "summary" (era from clothing/photo style, setting, number of people) and return an empty "people" list.`;

export interface Extraction {
  file: string;
  kind: string;
  title: string;
  summary: string;
  people: Candidate[];
  stories: (Story & { person?: string })[];
  imported?: { individuals: number; families: number; created: number; merged: number };
  cost: number;
  upload_id?: string;
  thumb?: boolean;
}

const SECRET = () => crypto.createHash('sha256').update(`gyh-upload|${env.supabaseKey || env.anthropicKey || 'dev'}`).digest();

/** Signs an extraction so the chat can trust it later (results travel via the browser). */
export function sign(x: Extraction, visitorId: string) {
  return crypto.createHmac('sha256', SECRET()).update(visitorId + '|' + JSON.stringify(x)).digest('base64url');
}
export function verify(x: Extraction, visitorId: string, sig: string) {
  const a = Buffer.from(sign(x, visitorId));
  const b = Buffer.from(String(sig || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseJson(text: string): any {
  const m = text.match(/```json\s*([\s\S]*?)```/) || text.match(/(\{[\s\S]*\})/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    try {
      return JSON.parse(m[1].replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
}

/** Turns the model's people list into placed cards (generation + relation text). */
export function placePeople(raw: any[], tree: Person[]): Candidate[] {
  const people: Candidate[] = raw
    .filter((r) => r?.name)
    .slice(0, 30)
    .map((r) => ({
      name: String(r.name).slice(0, 120),
      years: r.years ? String(r.years).slice(0, 40) : undefined,
      rel: r.rel ? String(r.rel).toLowerCase() : undefined,
      of: r.of ? String(r.of) : undefined,
      details: r.details ? String(r.details).slice(0, 400) : undefined,
      birth_place: r.birth_place || undefined,
      confidence: ['verified', 'likely', 'possible'].includes(r.confidence) ? r.confidence : 'likely',
      hook: r.hook ? String(r.hook).slice(0, 160) : undefined,
    }));
  if (!people.length) return [];
  const [root, ...rest] = people;
  // If the central person is already in the family tree, keep their generation.
  const known = tree.find((t) => t.name.toLowerCase() === root.name.toLowerCase());
  const g = known?.generation ?? 0;
  const placed = placeRelatives(rest, { name: root.name, pid: known?.pid || '', generation: g }).map((c) => ({
    ...c,
    of_pid: c.of_pid || undefined,
    relation: c.rel ? c.relation : undefined,
  }));
  return [{ ...root, generation: g, relation: known?.relation || 'Found in your upload' }, ...placed.map((c) => ({ ...c, relation: c.relation || 'Found in your upload' }))];
}

export async function extractFromFile(
  data: Buffer,
  mime: string,
  name: string,
  tier: Tier,
  tree: Person[],
): Promise<Extraction> {
  if (!hasClaude()) {
    // Demo mode: pretend we read a marriage certificate.
    await new Promise((r) => setTimeout(r, 900));
    return {
      file: name, kind: 'certificate', title: `Demo reading of ${name}`, cost: 0,
      summary: 'Demo mode — with an Anthropic key, every name, date and place in your file is read here.',
      people: placePeople(
        [
          { name: 'Walter Hoffmann', years: '1895–1961', details: 'Groom; carpenter of Cincinnati, Ohio. (Demo.)', confidence: 'verified', hook: 'Married on Christmas Eve 1919' },
          { name: 'Clara (Schulz) Hoffmann', years: '1898–1975', rel: 'wife', of: 'Walter Hoffmann', details: 'Bride; born in Covington, Kentucky. (Demo.)', confidence: 'verified' },
          { name: 'Ernst Hoffmann', years: 'c. 1860–?', rel: 'father', of: 'Walter Hoffmann', details: "Named as the groom's father. (Demo.)", confidence: 'likely' },
        ],
        tree,
      ),
      stories: [{ title: 'A Christmas Eve wedding', text: 'Walter and Clara married on 24 December 1919 at St. Paul’s, Cincinnati. (Demo.)', person: 'Walter Hoffmann' }],
    };
  }
  const t = TIERS[tier];
  const b64 = data.toString('base64');
  const ctx0 = tree.length ? `\n\nThe family confirmed so far (use these exact names in "of" when the file mentions them):\n${tree.map((p) => `- ${p.name}${p.years ? ` (${p.years})` : ''}`).join('\n')}` : '';
  let text: string;
  let cost: number;
  if (t.provider === 'google') {
    const g = await geminiGenerate({
      model: t.model, system: EXTRACT_SYSTEM, search: false, maxTokens: 12000,
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime, data: b64 } }, { text: `File name: ${name}${ctx0}\n\nExtract everything.` }] }],
    });
    text = g.text;
    cost = (g.usage.inTok * t.inPerM + g.usage.outTok * t.outPerM) / 1e6;
  } else {
  const client = new Anthropic({ apiKey: env.anthropicKey });
  const block: any =
    mime === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } }
      : { type: 'image', source: { type: 'base64', media_type: mime, data: b64 } };
  const ctx = tree.length ? `\n\nThe family confirmed so far (use these exact names in "of" when the file mentions them):\n${tree.map((p) => `- ${p.name}${p.years ? ` (${p.years})` : ''}`).join('\n')}` : '';
  const msg = await client.messages.create({
    model: t.model,
    max_tokens: 5000,
    system: EXTRACT_SYSTEM,
    messages: [{ role: 'user', content: [block, { type: 'text', text: `File name: ${name}${ctx}\n\nExtract everything.` }] }],
  });
  const u: any = msg.usage || {};
  cost = (((u.input_tokens || 0) + (u.cache_read_input_tokens || 0)) * t.inPerM + (u.output_tokens || 0) * t.outPerM) / 1e6;
  text = msg.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  }
  const j = parseJson(text) || {};
  return {
    file: name,
    kind: String(j.kind || 'document').slice(0, 40),
    title: String(j.title || name).slice(0, 160),
    summary: String(j.summary || '').slice(0, 1200),
    people: placePeople(Array.isArray(j.people) ? j.people : [], tree),
    stories: (Array.isArray(j.stories) ? j.stories : []).filter((s: any) => s?.text).slice(0, 10).map((s: any) => ({ title: String(s.title || '').slice(0, 120), text: String(s.text).slice(0, 900), person: s.person ? String(s.person) : undefined })),
    cost: Math.round(cost * 10000) / 10000,
  };
}
