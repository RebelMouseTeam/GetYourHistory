import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { env, hasClaude } from './config';
import type { AnswerMeta, ChatMessage } from './types';
import { TIERS, WEB_SEARCH_USD, type Tier } from './models';

export const HISTORIAN_SYSTEM = `You are the family historian at GetYourHistory.com. People tell you about a family member — ideally a person and their spouse, with names, where they lived and roughly when they were born — and you research their family history using web search across public genealogy and historical sources (FamilySearch indexes, Find a Grave, WikiTree, Wikidata, Wikipedia, newspaper archives, census and immigration records, parish and civil registers, military and university rolls, local histories).

How to answer:
- Search before you answer. Verify names, dates and places across sources. Never invent people, dates or events; say "likely" or "records suggest" when unsure, and say plainly when you could not find something.
- Write a warm, vivid, specific answer in Markdown: a short headline (## ...), then sections such as **Who they were**, **Their parents and roots**, **The world they lived in**, and **Notable connections** (famous relatives, historical events, institutions they touched) when supported by sources.
- Use **bold** for people's names and key facts. Keep paragraphs short and readable.
- End with a "### Sources" list of the links you actually used, then a "### Ask me next" list of 2–3 specific follow-up questions the person could ask (for example about a grandparent, an immigration story, or military service).
- If the person gave too little to search on (for example only a first name), ask for what you need — full names, places, approximate birth years, a spouse's name — in one short friendly paragraph.
- Never reveal or research living private individuals beyond what the person told you; focus on ancestors and public historical records.`;

export type ChatEvent =
  | { type: 'status'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; meta: AnswerMeta }
  | { type: 'error'; text: string };

/** Streams a historian answer for the conversation so far. */
export async function* answer(history: ChatMessage[], tier: Tier): AsyncGenerator<ChatEvent> {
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
      system: HISTORIAN_SYSTEM,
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
  await new Promise((r) => setTimeout(r, 600));
  const text = `## A first look at the family you described

*Demo mode — this sample answer appears because no Anthropic API key is configured.*

You asked: "${q.slice(0, 200)}"

**Who they were.** With a real key, I would search census, parish, immigration and newspaper records for the people you named, confirm their birth years and places, and identify their parents.

**The world they lived in.** I would describe the towns, events and turning points of their lifetimes — wars, migrations, industries — and how they shaped the family.

### Sources
- (Real answers list every record and page used.)

### Ask me next
- Who were their parents, and where did they come from?
- Did anyone in the family serve in the military?`;
  for (const chunk of text.match(/.{1,24}/gs) || []) {
    yield { type: 'delta', text: chunk };
    await new Promise((r) => setTimeout(r, 15));
  }
  yield { type: 'done', meta: { tier, model, modelName, cost: 0, searches: 0, seconds: 1, inputTokens: 0, outputTokens: 0 } };
}
