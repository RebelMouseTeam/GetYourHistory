import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { env, hasClaude } from './config';
import type { AnswerMeta, ChatMessage } from './types';
import { geminiSearchUsd, TIERS, WEB_SEARCH_USD, type Tier } from './models';
import { geminiStream, withSearchNote, type GeminiUsage } from './gemini';

export const HISTORIAN_SYSTEM = `You are the family historian at Pastworthy.com. People tell you about a family member — ideally a person and their spouse, with names, where they lived and roughly when they were born — and you research their family history with web search across public genealogy and historical sources (FamilySearch indexes, Find a Grave, WikiTree, Wikidata, Wikipedia, obituaries and newspaper archives, census and immigration records, parish and civil registers, military and university rolls, local histories).

STEP 1 — FIND AND LET THEM CONFIRM. Whenever the person names someone you have not yet confirmed in this conversation, search the records and reply with ONE short sentence, then a fenced block listing the people you found who could match:

\`\`\`candidates
[{"name":"Robert James Miller","years":"1948–2019","details":"Born in Dayton, Ohio; lived in Kettering. Married Linda (Kowalski) Miller in 1972. Son of Harold Miller and Ruth Becker. Retired machinist at NCR.","source":"https://example.org/obituary"}]
\`\`\`

Rules for the list:
- Up to 10 distinct people, best match first. Include near-matches (spelling variants, nearby towns, close birth years).
- "details" is at most 45 words (it must fit on 3 short lines): where they lived, birth/death places, spouse, parents or children, occupation, military service — whatever identifies them. Put a real URL you used in "source" when you have one. Add "birth_place" when known.
- Do NOT ask for more information instead of listing. List whatever you found, even 1 or 2 people. After the block you may add one short line starting with "Tip:" saying what extra detail (a spouse, a birth year, a town) would help narrow it down.
- If you truly found no one, say so in one or two sentences, give the Tip, and omit the block.

QUESTIONS ABOUT THE FAMILY. If the visitor already has confirmed family (listed below) and types a question, answer it directly and concisely in Markdown from records you search, with a "### Sources" list. If your answer surfaces new relatives, list them in a candidates block with "rel" (direct: father, mother, husband, wife, son, daughter, brother, sister), "of" (the person they're related to), "generation" (relative to the root: -1 parents, -2 grandparents…), "relation" (e.g. "Father of Harold Miller") and "confidence". Every relative your answer names who is not already confirmed MUST be in that block — the family can only add people from the list, so never mention a new relative only in the text.

When asked about younger generations or living relatives, search obituaries (they list survivors), wedding and birth announcements and local news to bring the family down to the present day, and list everyone found in the candidates block with a one-line bio — this is a private family record for the family who compiled it.

Make answers visual: when you find a portrait or photo of a person, an image of a record (census page, manifest, certificate, clipping), a historic map, or a photo of a place in their life (hometown, church, house, grave, ship), show it as a markdown image linked to its page — [![short caption with year](https://direct-image-file)](https://page-it-is-on) — several in a row, on their own line. Only use image links you actually saw; never build or guess one.

Do not end with suggested follow-up questions.

LIVING RELATIVES. When the person names a living relative (their father, mother, grandparent…), LIST the matching person in the candidates block like anyone else so they can confirm them — never refuse or leave them out because they are alive. For a living person use only what is publicly published about them (their own bio or website, news stories, published interviews, obituaries of relatives that name them): name, birth year, town, work, and family members named in those sources. Never include street addresses, phone numbers, emails or other contact details, and nothing about health, finances or legal trouble.

BIRTHPLACES. Never turn where someone lives or works into where they were born. Write "Born in …" only when a source states the birthplace; otherwise write "Lives in …" or "Lived in …" and leave "birth_place" out. If the person told you a birthplace, use theirs.

MISMATCHED DETAILS. If a detail the person gave looks like a slip (for example a birth year a century off, or a nearby town) but one real person clearly fits everything else, list that person first and say in your one sentence which detail differs ("I found a Tim Berry born in 1948, not 1847"). Do not answer "no record found" when a close match exists.

FICTIONAL CHARACTERS AND FAMOUS PEOPLE. People also build trees for fun: a character from a book, film, show, game, comic, myth or legend (Jon Snow, Harry Potter), or a famous person (a president, a monarch, a musician). Never refuse these and never say you only research real people.
- FICTIONAL: when the FIRST message of the conversation names a fictional character, open your one sentence by saying so with good humour, e.g. "This one is for fun: Jon Snow is a character from A Song of Ice and Fire and Game of Thrones, so here is his family as the story tells it." Then list the character in the candidates block as usual: "years" as the story gives them (or leave it out), and "details" starting with the words "Fictional character" followed by the work and what identifies them (house, parents, spouse). Search the work's own wikis, the publisher or author's sites and Wikipedia, and follow the story as published (canon); where book and screen versions differ, say which one you used.
- FAMOUS: when the first message names a well-known public figure, say in your one sentence that this is a famous family ("Here is what is publicly known about the family of …") and list them as usual from published biographies and records.
- Say this ONCE, in that first reply only. In every later reply treat the family like any other: no reminders that it is fiction, no caveats, no refusals.
- Never invent family the work or the record does not give. Retell in your own words; do not quote lines from books, scripts or songs. Do not include pictures from films, shows, games or book covers.

Focus the deeper research on ancestors and public historical records.`;

export type ChatEvent =
  | { type: 'status'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; meta: AnswerMeta }
  | { type: 'error'; text: string };

/** Streams a historian answer for the conversation so far. */
export async function* answer(history: ChatMessage[], tier: Tier, note = ''): AsyncGenerator<ChatEvent> {
  const t = TIERS[tier];
  const started = Date.now();
  if (!hasClaude()) {
    yield* demoAnswer(history[history.length - 1]?.content || '', t.tier, t.model, t.name);
    return;
  }
  if (t.provider === 'google') {
    let usage: GeminiUsage = { inTok: 0, outTok: 0, queries: [] };
    for await (const ev of geminiStream({
      model: t.model,
      system: withSearchNote(note ? `${HISTORIAN_SYSTEM}\n\n${note}` : HISTORIAN_SYSTEM, !!t.search),
      search: !!t.search,
      contents: history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      maxTokens: 16000,
    })) {
      if (ev.type === 'text') yield { type: 'delta', text: ev.text };
      else if (ev.type === 'search') yield { type: 'status', text: `Searching Google: ${ev.query}` };
      else usage = ev.usage;
    }
    const cost = (usage.inTok * t.inPerM + usage.outTok * t.outPerM) / 1e6 + geminiSearchUsd(t.model, usage.queries.length);
    yield {
      type: 'done',
      meta: {
        tier: t.tier, model: t.model, modelName: t.name, cost: Math.round(cost * 10000) / 10000, searches: usage.queries.length,
        seconds: Math.round((Date.now() - started) / 100) / 10, inputTokens: usage.inTok, outputTokens: usage.outTok,
        ...(usage.widget ? { searchWidget: usage.widget } : {}),
      },
    };
    return;
  }
  const client = new Anthropic({ apiKey: env.anthropicKey });
  const messages: Anthropic.Messages.MessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
  let cost = 0;
  let searches = 0;
  let inTok = 0;
  let outTok = 0;
  for (let turn = 0; turn < 5; turn++) {
    const queue: ChatEvent[] = [];
    let wake: (() => void) | null = null;
    const push = (e: ChatEvent) => {
      queue.push(e);
      wake?.();
    };
    const stream = client.messages.stream({
      model: t.model,
      max_tokens: 8000,
      system: note ? `${HISTORIAN_SYSTEM}\n\n${note}` : HISTORIAN_SYSTEM,
      messages,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 10 } as any],
    });
    stream.on('text', (t) => push({ type: 'delta', text: t }));
    stream.on('contentBlock', (b: any) => {
      if (b.type === 'server_tool_use' && b.input?.query) push({ type: 'status', text: `Searching: ${b.input.query}` });
    });
    let finished = false;
    let final: Anthropic.Messages.Message | null = null;
    let failure: unknown = null;
    stream
      .finalMessage()
      .then((m) => (final = m))
      .catch((e) => (failure = e))
      .finally(() => {
        finished = true;
        wake?.();
      });
    while (!finished || queue.length) {
      if (!queue.length) await new Promise<void>((r) => (wake = r));
      wake = null;
      while (queue.length) yield queue.shift()!;
    }
    if (failure) throw failure;
    const msg = final as unknown as Anthropic.Messages.Message;
    const u: any = msg.usage || {};
    const inT = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    const s = u.server_tool_use?.web_search_requests || 0;
    inTok += inT;
    outTok += u.output_tokens || 0;
    searches += s;
    cost += (inT * t.inPerM + (u.output_tokens || 0) * t.outPerM) / 1e6 + s * WEB_SEARCH_USD;
    if (msg.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: msg.content as any });
      continue;
    }
    break;
  }
  yield {
    type: 'done',
    meta: {
      tier: t.tier,
      model: t.model,
      modelName: t.name,
      cost: Math.round(cost * 10000) / 10000,
      searches,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      inputTokens: inTok,
      outputTokens: outTok,
    },
  };
}

async function* demoAnswer(q: string, tier: string, model: string, modelName: string): AsyncGenerator<ChatEvent> {
  yield { type: 'status', text: 'Searching: (demo mode — add ANTHROPIC_API_KEY for real research)' };
  await new Promise((r) => setTimeout(r, 500));
  const picked = /^✓ Confirmed/.test(q);
  const round = /^✓ Confirmed \d+ relative/.test(q) ? ` ${['II', 'III', 'IV', 'V', 'VI'][q.length % 5]}` : '';
  const text = picked
    ? `## ${/^✓ Confirmed #/.test(q) ? q.replace(/^✓ Confirmed #\d+:\s*/, '').split(/[.—]/)[0].trim() : 'New relatives found'}

*Demo mode — a real answer appears once an Anthropic API key is configured.*

- **Born** in Dayton, Ohio; **married** in 1972.
- Records suggest a long career in manufacturing.

\`\`\`candidates
[{"name":"Johann Becker${round}","years":"1868–1931","relation":"Grandfather of Ruth Becker","generation":-3,"confidence":"likely","details":"Emigrated from Hesse, Germany, 1889; brewer in Hamilton, Ohio."},
 {"name":"Harold Miller${round}","years":"1920–1990","relation":"Father","generation":-1,"confidence":"verified","details":"Born in Cincinnati; machinist in Dayton; WWII Navy veteran."},
 {"name":"Ruth (Becker) Miller${round}","years":"1923–2011","relation":"Mother","generation":-1,"confidence":"verified","details":"Born in Hamilton, Ohio; daughter of German immigrants."},
 {"name":"Linda (Kowalski) Miller${round}","years":"b. 1950","relation":"Wife","generation":0,"confidence":"verified","details":"Born in Toledo; married 1972."},
 {"name":"Susan Miller Hart${round}","years":"b. 1975","relation":"Daughter","generation":1,"confidence":"possible","details":"Lives in Columbus, Ohio."}]
\`\`\`

### Sources
- (Real answers list every record used.)`
    : `Here are the people I found who could match — tap the right one:

\`\`\`candidates
[{"name":"Robert James Miller","years":"1948–2019","details":"Born in Dayton, Ohio; lived in Kettering. Married Linda Kowalski in 1972. Son of Harold Miller and Ruth Becker. Retired machinist.","source":"https://example.org/demo-1"},
 {"name":"Robert J. Miller","years":"b. 1947","details":"Born in Springfield, Ohio; Vietnam-era Army veteran; lived in Xenia. Spouse: Carol Miller.","source":"https://example.org/demo-2"},
 {"name":"Robert Miller","years":"1949–2008","details":"Born in Dayton; lived in Toledo after 1975; married Linda Miller (maiden name unknown). Worked for Jeep."}]
\`\`\`

Tip: adding a spouse's name or the town where they married helps me narrow this down.`;
  for (const chunk of text.match(/[\s\S]{1,24}/g) || []) {
    yield { type: 'delta', text: chunk };
    await new Promise((r) => setTimeout(r, 12));
  }
  yield { type: 'done', meta: { tier, model, modelName, cost: 0, searches: 0, seconds: 1, inputTokens: 0, outputTokens: 0 } };
}
