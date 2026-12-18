import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { env, hasClaude } from './config';
import type { AnswerMeta, ChatMessage } from './types';
import { TIERS, WEB_SEARCH_USD, type Tier } from './models';

export const HISTORIAN_SYSTEM = `You are the family historian at GetYourHistory.com. People tell you about a family member — ideally a person and their spouse, with names, where they lived and roughly when they were born — and you research their family history with web search across public genealogy and historical sources (FamilySearch indexes, Find a Grave, WikiTree, Wikidata, Wikipedia, obituaries and newspaper archives, census and immigration records, parish and civil registers, military and university rolls, local histories).

STEP 1 — FIND AND LET THEM CONFIRM. Whenever the person names someone you have not yet confirmed in this conversation, search the records and reply with ONE short sentence, then a fenced block listing the real people you found who could match:

\`\`\`candidates
[{"name":"Robert James Miller","years":"1948–2019","details":"Born in Dayton, Ohio; lived in Kettering. Married Linda (Kowalski) Miller in 1972. Son of Harold Miller and Ruth Becker. Retired machinist at NCR.","source":"https://example.org/obituary"}]
\`\`\`

Rules for the list:
- Up to 10 distinct people, best match first. Include near-matches (spelling variants, nearby towns, close birth years).
- "details" is at most 45 words (it must fit on 3 short lines): where they lived, birth/death places, spouse, parents or children, occupation, military service — whatever identifies them. Put a real URL you used in "source" when you have one.
- Do NOT ask for more information instead of listing. List whatever you found, even 1 or 2 people. After the block you may add one short line starting with "Tip:" saying what extra detail (a spouse, a birth year, a town) would help narrow it down.
- If you truly found no one, say so in one or two sentences, give the Tip, and omit the block.

STEP 2 — CONFIRMED PERSON → THEIR WHOLE FAMILY. A user message starting with "✓ Confirmed" means they tapped a match: that person is now confirmed as part of their family, with the details and record you found. Do not ask them anything. Immediately:
1. Search hard for everything about that person AND every relative you can find: parents, spouse(s), children, siblings, grandparents, in-laws — from obituaries (they list survivors and predeceased relatives), Find a Grave family links, census households, marriage and birth records, family trees.
2. Write a short profile (Markdown): a "## Name (years)" headline, then 3–6 short sentences or bullets of verified facts — birth, marriage, places lived, work, service, death, burial, anything notable. Use **bold** for names and dates. Say "likely" or "records suggest" when unsure; never invent.
3. Then list EVERY relative you found as a candidates block (up to 15), closest relatives first. Each one MUST have "relation" saying how they relate to the confirmed person, e.g. "Father of Robert James Miller", "Wife of Robert James Miller", "Daughter of Harold Miller". Include their years, and in "details" (max 45 words) where they lived and what identifies them. Do NOT list anyone already in the confirmed family.
4. A short "### Sources" list of links you used.
If you found no relatives at all, say so plainly and suggest one detail that would help (a spouse's maiden name, a town, a parent's name).

ALWAYS finish every reply with a fenced block of 2–3 short, specific follow-up questions the person could tap next (do not also write them as prose):

\`\`\`followups
["Who were Robert's parents and where did they come from?", "Did Robert serve in the military?"]
\`\`\`

Never research living private individuals beyond what the person told you; focus on ancestors and public historical records.`;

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
      max_tokens: 4096,
      system: note ? `${HISTORIAN_SYSTEM}\n\n${note}` : HISTORIAN_SYSTEM,
      messages,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 8 } as any],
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
  const picked = /^✓ Confirmed #\d+/.test(q);
  const text = picked
    ? `## ${q.replace(/^✓ Confirmed #\d+:\s*/, '').split(/[.—]/)[0].trim()}

*Demo mode — a real answer appears once an Anthropic API key is configured.*

- **Born** in Dayton, Ohio; **married** in 1972.
- Records suggest a long career in manufacturing.

\`\`\`candidates
[{"name":"Harold Miller","years":"1920–1990","relation":"Father","details":"Born in Cincinnati; machinist in Dayton; WWII Navy veteran."},
 {"name":"Ruth (Becker) Miller","years":"1923–2011","relation":"Mother","details":"Born in Hamilton, Ohio; daughter of German immigrants."},
 {"name":"Linda (Kowalski) Miller","years":"b. 1950","relation":"Wife","details":"Born in Toledo; married 1972."},
 {"name":"Susan Miller Hart","years":"b. 1975","relation":"Daughter","details":"Lives in Columbus, Ohio."}]
\`\`\`

### Sources
- (Real answers list every record used.)

\`\`\`followups
["Where did the Becker family come from in Germany?", "Did Harold Miller serve in WWII?"]
\`\`\``
    : `Here are the people I found who could match — tap the right one:

\`\`\`candidates
[{"name":"Robert James Miller","years":"1948–2019","details":"Born in Dayton, Ohio; lived in Kettering. Married Linda Kowalski in 1972. Son of Harold Miller and Ruth Becker. Retired machinist.","source":"https://example.org/demo-1"},
 {"name":"Robert J. Miller","years":"b. 1947","details":"Born in Springfield, Ohio; Vietnam-era Army veteran; lived in Xenia. Spouse: Carol Miller.","source":"https://example.org/demo-2"},
 {"name":"Robert Miller","years":"1949–2008","details":"Born in Dayton; lived in Toledo after 1975; married Linda Miller (maiden name unknown). Worked for Jeep."}]
\`\`\`

Tip: adding a spouse's name or the town where they married helps me narrow this down.

\`\`\`followups
["Search for his wife, Linda Kowalski, born 1950 in Toledo", "Search for his parents, Harold Miller and Ruth Becker"]
\`\`\``;
  for (const chunk of text.match(/[\s\S]{1,24}/g) || []) {
    yield { type: 'delta', text: chunk };
    await new Promise((r) => setTimeout(r, 12));
  }
  yield { type: 'done', meta: { tier, model, modelName, cost: 0, searches: 0, seconds: 1, inputTokens: 0, outputTokens: 0 } };
}
