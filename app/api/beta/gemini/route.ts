import { hasGemini } from '@/lib/config';
import { betaOn } from '@/lib/beta';
import { geminiGenerate, withSearchNote } from '@/lib/gemini';
import { geminiSearchUsd, TIERS, type TierInfo } from '@/lib/models';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Beta-only live test of both Gemini models, step by step:
//  1. Flash-Lite with no search (answers and file reading)
//  2. the Google Search model (record searches for people and relatives) — must actually search.
export async function GET() {
  const enc = new TextEncoder();
  const started = Date.now();
  const secs = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
  const stream = new ReadableStream({
    async start(c) {
      const say = (s: string) => c.enqueue(enc.encode(s + '\n'));
      const run = async (t: TierInfo, question: string) => {
        say(`\n=== ${t.name} (${t.model}) · Google Search ${t.search ? 'ON' : 'off'} ===`);
        say(`[${secs()}] Asking…`);
        const beat = setInterval(() => say(`[${secs()}] still waiting for Google…`), 10_000);
        try {
          const { text, usage } = await geminiGenerate({
            model: t.model,
            system: withSearchNote('You are a genealogist. Answer in at most three sentences and name your sources.', !!t.search),
            search: !!t.search,
            contents: [{ role: 'user', parts: [{ text: question }] }],
            maxTokens: 4000,
            timeoutMs: 45_000,
            retries: 1,
          });
          const cost = (usage.inTok * t.inPerM + usage.outTok * t.outPerM) / 1e6 + geminiSearchUsd(t.model, usage.queries.length);
          say(`[${secs()}] OK — answered.`);
          say(text.trim().slice(0, 900));
          if (t.search) say(usage.queries.length ? `\n✅ Google Search used: ${usage.queries.length} searches — ${usage.queries.map((q) => `"${q}"`).join(', ')}` : '\n⚠️ Google Search was NOT used for this answer (the model answered from memory).');
          say(`Tokens ${usage.inTok} in / ${usage.outTok} out · cost about $${cost.toFixed(4)}`);
          return true;
        } catch (e: any) {
          say(`[${secs()}] FAILED: ${String(e?.message || e).slice(0, 500)}`);
          return false;
        } finally {
          clearInterval(beat);
        }
      };
      try {
        if (!betaOn()) return say('Beta tools are turned off.');
        if (!hasGemini()) return say('FAILED: GEMINI_API_KEY is not set in Vercel.');
        say('Gemini test');
        const a = await run(TIERS.gemini, 'Where and when was Annie Moore, the first immigrant processed at Ellis Island, born, and where is she buried?');
        const b = await run(TIERS.gemini_search, 'Search the records: who were the parents, husband and children of Annie Moore (1874–1924), the first immigrant processed at Ellis Island? Give their names.');
        say(`\nRESULT: Flash-Lite ${a ? 'works' : 'FAILED'} · search model ${b ? 'works' : 'FAILED'}`);
        if (!b) say('If the search model failed with "not found", set MODEL_GEMINI_SEARCH in Vercel to gemini-3.6-flash or gemini-3.8-flash. If it failed with a quota error, billing is not on for this Google project yet.');
      } finally {
        c.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}
