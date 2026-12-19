import 'server-only';
import { env, geminiSearchOn } from './config';

// Google Gemini with Grounding with Google Search, called over REST (generateContent).
// Used when a tester picks the Gemini model in the Beta panel.

const API = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface GeminiTurn {
  role: 'user' | 'model';
  parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[];
}

export interface GeminiUsage {
  inTok: number;
  outTok: number;
  queries: string[];
  widget?: string; // Google's required "Search suggestions" HTML
}

interface Opts {
  model: string;
  system: string;
  contents: GeminiTurn[];
  search?: boolean;
  maxTokens?: number;
  timeoutMs?: number; // per attempt (default 4 minutes)
  retries?: number; // when Google is busy (default 2)
}

function body({ system, contents, search = geminiSearchOn(), maxTokens = 8000 }: Opts) {
  return JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents,
    ...(search ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: { maxOutputTokens: maxTokens },
  });
}

const headers = () => ({ 'x-goog-api-key': env.geminiKey, 'Content-Type': 'application/json' });

/** POST with retries when Google is busy (503 / 500), and a time limit on each attempt. */
async function post(url: string, payload: string, o: Opts): Promise<Response> {
  const tries = o.retries ?? 2;
  const ms = o.timeoutMs ?? 240_000;
  for (let i = 0; ; i++) {
    let r: Response;
    try {
      r = await fetch(url, { method: 'POST', headers: headers(), body: payload, signal: AbortSignal.timeout(ms) });
    } catch (e: any) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error(`Gemini did not answer within ${Math.round(ms / 1000)}s`);
      throw new Error(`Could not reach Gemini: ${String(e?.message || e).slice(0, 200)}`);
    }
    if ((r.status !== 503 && r.status !== 500) || i >= tries) return r;
    await new Promise((res) => setTimeout(res, i ? 4000 : 1500));
  }
}

async function fail(r: Response): Promise<never> {
  const t = await r.text().catch(() => '');
  let msg = t;
  try {
    msg = JSON.parse(t)?.error?.message || t;
  } catch {}
  throw new Error(`Gemini ${r.status}: ${String(msg).slice(0, 300)}`);
}

function readUsage(j: any, into: GeminiUsage) {
  const u = j?.usageMetadata;
  if (u) {
    into.inTok = (u.promptTokenCount || 0) + (u.toolUsePromptTokenCount || 0);
    into.outTok = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
  }
  const g = j?.candidates?.[0]?.groundingMetadata;
  if (g?.webSearchQueries?.length) for (const q of g.webSearchQueries) if (!into.queries.includes(q)) into.queries.push(q);
  if (g?.searchEntryPoint?.renderedContent) into.widget = g.searchEntryPoint.renderedContent;
}

const textOf = (j: any) =>
  (j?.candidates?.[0]?.content?.parts || [])
    .filter((p: any) => typeof p.text === 'string' && !p.thought)
    .map((p: any) => p.text)
    .join('');

/** Added to the instructions when Gemini runs without Google Search. */
export const NO_SEARCH_NOTE = `IMPORTANT: In this session you cannot search the web. Answer from what you already know about historical records, places, families and events. Do not say you searched or opened a record. Be honest about certainty: use "verified" only for facts you are sure of, "likely" or "possible" otherwise, and only give a source URL when you are confident it exists — otherwise leave it out.`;

export const withSearchNote = (system: string) => (geminiSearchOn() ? system : `${system}\n\n${NO_SEARCH_NOTE}`);

/** One grounded call; returns the whole answer. */
export async function geminiGenerate(o: Opts): Promise<{ text: string; usage: GeminiUsage }> {
  const r = await post(`${API}/${encodeURIComponent(o.model)}:generateContent`, body(o), o);
  if (!r.ok) await fail(r);
  const j = await r.json();
  const usage: GeminiUsage = { inTok: 0, outTok: 0, queries: [] };
  readUsage(j, usage);
  const text = textOf(j);
  if (!text) {
    const why = j?.candidates?.[0]?.finishReason || j?.promptFeedback?.blockReason || 'empty answer';
    throw new Error(`Gemini returned no text (${why})`);
  }
  return { text, usage };
}

/** Streams a grounded answer: text pieces as they arrive, search queries when Google reports them. */
export async function* geminiStream(o: Opts): AsyncGenerator<{ type: 'text'; text: string } | { type: 'search'; query: string } | { type: 'usage'; usage: GeminiUsage }> {
  const r = await post(`${API}/${encodeURIComponent(o.model)}:streamGenerateContent?alt=sse`, body(o), o);
  if (!r.ok || !r.body) await fail(r);
  const usage: GeminiUsage = { inTok: 0, outTok: 0, queries: [] };
  const reader = r.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      let j: any;
      try {
        j = JSON.parse(line.slice(5));
      } catch {
        continue;
      }
      const before = usage.queries.length;
      readUsage(j, usage);
      for (const q of usage.queries.slice(before)) yield { type: 'search', query: q };
      const t = textOf(j);
      if (t) yield { type: 'text', text: t };
    }
  }
  yield { type: 'usage', usage };
}

/** Cheapest possible check that the key works and the model exists (no tokens used). */
export async function geminiModelCheck(model: string) {
  const r = await fetch(`${API}/${encodeURIComponent(model)}`, { headers: headers() });
  if (!r.ok) await fail(r);
}
