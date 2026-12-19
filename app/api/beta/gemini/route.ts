import { NextResponse } from 'next/server';
import { hasGemini } from '@/lib/config';
import { betaOn } from '@/lib/beta';
import { geminiGenerate, withSearchNote } from '@/lib/gemini';
import { geminiSearchOn } from '@/lib/config';
import { geminiSearchUsd, TIERS } from '@/lib/models';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Beta-only live test: asks Gemini one genealogy question with Google Search on,
// to prove the key, the model and search grounding all work. Costs a fraction of a cent.
export async function GET() {
  if (!betaOn()) return NextResponse.json({ error: 'Beta tools are turned off.' }, { status: 403 });
  if (!hasGemini()) return NextResponse.json({ ok: false, error: 'GEMINI_API_KEY is not set in Vercel (or the site was not redeployed after adding it).' });
  const t = TIERS.gemini;
  const started = Date.now();
  try {
    const { text, usage } = await geminiGenerate({
      model: t.model,
      system: withSearchNote('You are a genealogist. Answer in at most three sentences and name your sources.'),
      contents: [{ role: 'user', parts: [{ text: 'Where and when was Annie Moore, the first immigrant processed at Ellis Island, born, and where is she buried?' }] }],
      maxTokens: 2000,
    });
    const cost = (usage.inTok * t.inPerM + usage.outTok * t.outPerM) / 1e6 + geminiSearchUsd(t.model, usage.queries.length);
    return NextResponse.json({
      ok: true,
      model: t.model,
      googleSearch: !geminiSearchOn() ? 'off (free tier — set GEMINI_SEARCH=on after turning on billing)' : usage.queries.length ? `used (${usage.queries.length} searches)` : 'NOT used — the model answered from memory',
      searches: usage.queries,
      answer: text.slice(0, 800),
      tokens: { in: usage.inTok, out: usage.outTok },
      costUsd: Math.round(cost * 10000) / 10000,
      seconds: Math.round((Date.now() - started) / 100) / 10,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, model: t.model, error: String(e?.message || e).slice(0, 400) });
  }
}
