import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import crypto from 'crypto';
import { env, hasClaude } from './config';
import { geminiGenerate } from './gemini';
import { TIERS, type Tier } from './models';
import type { ArchivePerson } from './archive';

// Writes each person's life story ONCE from their saved research, as colorful as the records
// allow and full of pictures. The story is saved on the person and reused instantly; it's only
// rewritten when the research behind it changes (new relatives linked, new stories or pictures).

export interface StoryRelative {
  name: string;
  rel: string;
  years?: string;
}

const STORY_SYSTEM = `You write one chapter of a family's history book: the life story of ONE person, for their descendants to read and share with pride.

Make it vivid, warm and colorful — a story, not a list. 350–600 words of Markdown. Do NOT start with their name as a heading (the book adds it). Open with a striking first sentence.

Bring their world to life:
- How they lived day to day: work, home, food, clothes, money, faith, customs, what a normal week looked like.
- Every place they lived and every move they made — where, when and why (war, work, land, love, hunger, faith). Describe the journey.
- Courage: hardships survived, risks taken, moments they were brave or heroic. If the records show they did wrong — crimes, cruelty, scandal — say so honestly; villains are part of a family's history too.
- The history around them (wars, revolutions, epidemics, booms and busts, migrations) and how it touched their life.
- Their family: parents, spouse, children — by name — and what happened to them.

Rules:
- Use ONLY the facts in the research notes for names, dates, places and events. Historical background is welcome but must read as background ("Like most ranchers in 1880s Sonora…"), never as a new fact about them. Never invent people, dates, quotes or events. If little is known, say so gracefully and paint their times instead.
- PICTURES: put EVERY picture from the notes into the story, each exactly as given — [![caption](image-url)](page-url) — 2 or 3 per line, placed between paragraphs where they fit (the portrait near the top, maps where you describe moves, records where you mention them). Never change or invent an image URL.
- End with two short sections:
  **Timeline** — a bullet list, one line each: "**1858** — Born in …".
  **Places** — a bullet list of the places in their life, each linked to a map: [Place name](https://www.google.com/maps/search/?api=1&query=Place+name+URL+encoded).
- Output only the Markdown story.`;

/** A fingerprint of everything the story is based on: if it changes, the story is rewritten. */
export function storyBasis(p: ArchivePerson, rels: StoryRelative[]): string {
  const data = {
    s: (p.stories || []).map((x) => x.title).sort(),
    f: (p.facts || []).length,
    m: (p.media || []).map((x) => x.url).sort(),
    r: rels.map((r) => `${r.rel}:${r.name}`).sort(),
    sum: (p.summary || '').length,
  };
  return crypto.createHash('sha1').update(JSON.stringify(data)).digest('hex').slice(0, 16);
}

function notes(p: ArchivePerson, rels: StoryRelative[]) {
  return JSON.stringify(
    {
      name: p.full_name,
      born: [p.birth_date, p.birth_place].filter(Boolean).join(', ') || undefined,
      died: [p.death_date, p.death_place].filter(Boolean).join(', ') || undefined,
      buried: p.burial_place || undefined,
      occupation: p.occupation || undefined,
      summary: p.summary || undefined,
      facts: p.facts?.length ? p.facts : undefined,
      stories: (p.stories || []).map((s) => ({ title: s.title, text: s.text, record: s.source })),
      family: rels.map((r) => `${r.rel}: ${r.name}${r.years ? ` (${r.years})` : ''}`),
      pictures: (p.media || []).map((m) => ({ kind: m.kind, caption: m.caption, image: m.url, page: m.page || m.url })),
    },
    null,
    1,
  );
}

/** Writes the story (no web search: everything comes from the saved research). */
export async function writeStory(p: ArchivePerson, rels: StoryRelative[], tier: Tier): Promise<{ md: string; cost: number; inTok: number; outTok: number }> {
  const t = TIERS[tier === 'gemini_search' ? 'gemini' : tier];
  const user = `Research notes for this person (JSON):\n${notes(p, rels)}\n\nWrite their story.`;
  if (t.provider === 'google') {
    const g = await geminiGenerate({ model: t.model, system: STORY_SYSTEM, search: false, contents: [{ role: 'user', parts: [{ text: user }] }], maxTokens: 4000, timeoutMs: 90_000 });
    return { md: g.text.trim(), cost: (g.usage.inTok * t.inPerM + g.usage.outTok * t.outPerM) / 1e6, inTok: g.usage.inTok, outTok: g.usage.outTok };
  }
  if (!hasClaude()) return { md: demoStory(p, rels), cost: 0, inTok: 0, outTok: 0 };
  const client = new Anthropic({ apiKey: env.anthropicKey });
  const msg = await client.messages.create({ model: t.model, max_tokens: 4000, system: STORY_SYSTEM, messages: [{ role: 'user', content: user }] });
  const u: any = msg.usage || {};
  const inTok = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0);
  const outTok = u.output_tokens || 0;
  const md = msg.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
  return { md, cost: (inTok * t.inPerM + outTok * t.outPerM) / 1e6, inTok, outTok };
}

function demoStory(p: ArchivePerson, rels: StoryRelative[]) {
  const pics = (p.media || []).map((m) => `[![${m.caption || m.kind}](${m.url})](${m.page || m.url})`).join(' ');
  const fam = rels.length ? `Their family included ${rels.map((r) => `${r.name} (${r.rel})`).join(', ')}.` : '';
  return [
    `${p.full_name} lived through remarkable times. ${p.summary || ''} (Demo story.)`,
    pics,
    ...(p.stories || []).map((s) => `**${s.title}.** ${s.text}`),
    fam,
    '**Timeline**',
    `- **${(p.birth_date || '').slice(0, 4) || '—'}** — Born${p.birth_place ? ` in ${p.birth_place}` : ''}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
