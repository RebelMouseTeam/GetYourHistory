import { geminiSearchOn, hasGemini } from '@/lib/config';
import { betaOn } from '@/lib/beta';
import { geminiGenerate, withSearchNote } from '@/lib/gemini';
import { geminiSearchUsd, TIERS } from '@/lib/models';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Beta-only live test: asks Gemini one genealogy question and shows each step as it happens,
// so a slow or failing call is visible instead of a blank page. Costs a fraction of a cent (free tier: $0).
export async function GET() {
  const enc = new TextEncoder();
  const started = Date.now();
  const secs = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
  const stream = new ReadableStream({
    async start(c) {
      const say = (s: string) => c.enqueue(enc.encode(s + '\n'));
      try {
        if (!betaOn()) return say('Beta tools are turned off.');
        if (!hasGemini()) return say('FAILED: GEMINI_API_KEY is not set in Vercel (or the site was not redeployed after adding it).');
        const t = TIERS.gemini;
        say(`Gemini test · model ${t.model} · Google Search ${geminiSearchOn() ? 'on' : 'off (free tier)'}`);
        say(`[${secs()}] Asking Gemini…`);
        const beat = setInterval(() => say(`[${secs()}] still waiting for Google…`), 10_000);
        try {
          const { text, usage } = await geminiGenerate({
            model: t.model,
            system: withSearchNote('You are a genealogist. Answer in at most three sentences.'),
            contents: [{ role: 'user', parts: [{ text: 'Where and when was Annie Moore, the first immigrant processed at Ellis Island, born, and where is she buried?' }] }],
            maxTokens: 4000,
            timeoutMs: 45_000,
            retries: 1,
          });
          const cost = (usage.inTok * t.inPerM + usage.outTok * t.outPerM) / 1e6 + geminiSearchUsd(t.model, usage.queries.length);
          say(`[${secs()}] OK — Gemini answered.\n`);
          say(text.trim().slice(0, 1200));
          say(`\nTokens: ${usage.inTok} in / ${usage.outTok} out · searches: ${usage.queries.length} · cost on the paid tier: $${cost.toFixed(4)} (free tier: $0)`);
        } finally {
          clearInterval(beat);
        }
      } catch (e: any) {
        say(`[${secs()}] FAILED: ${String(e?.message || e).slice(0, 500)}`);
      } finally {
        c.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}
