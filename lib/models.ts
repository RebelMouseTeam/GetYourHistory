// Model tiers for the historian. Prices are USD per million tokens (Anthropic
// pricing page, Dec 2026). IDs can be overridden in Vercel if Anthropic renames them.

export type Tier = 'cheap' | 'moderate' | 'premium' | 'gemini';

export interface TierInfo {
  tier: Tier;
  provider: 'anthropic' | 'google';
  label: string;
  model: string;
  name: string;
  inPerM: number;
  outPerM: number;
  blurb: string;
}

export const TIERS: Record<Tier, TierInfo> = {
  cheap: {
    tier: 'cheap',
    provider: 'anthropic',
    label: 'Cheap',
    model: process.env.MODEL_CHEAP || 'claude-haiku-5-5',
    name: 'Haiku 5.5',
    inPerM: 0.1,
    outPerM: 0.5,
    blurb: '$0.10 / $0.50 per M tokens',
  },
  moderate: {
    tier: 'moderate',
    provider: 'anthropic',
    label: 'Moderate',
    model: process.env.MODEL_MODERATE || 'claude-sonnet-5-5',
    name: 'Sonnet 5.5',
    inPerM: 2,
    outPerM: 10,
    blurb: '$2 / $10 per M tokens',
  },
  premium: {
    tier: 'premium',
    provider: 'anthropic',
    label: 'Premium',
    model: process.env.MODEL_PREMIUM || 'claude-opus-5-5',
    name: 'Opus 5.5',
    inPerM: 4,
    outPerM: 20,
    blurb: '$4 / $20 per M tokens',
  },
  // Google Gemini with Grounding with Google Search (needs GEMINI_API_KEY).
  // Google Search grounding needs a billed (paid-tier) Google project: on the free tier it is not
  // available for Gemini 3+, and gemini-2.5 models are closed to new users. MODEL_GEMINI overrides.
  gemini: geminiTier(process.env.MODEL_GEMINI || 'gemini-3.5-flash-lite'),
};

function geminiTier(model: string): TierInfo {
  const early = Date.now() < Date.UTC(2027, 0, 1);
  const PRICES: Record<string, [string, number, number]> = {
    'gemini-2.5-flash-lite': ['Gemini 2.5 Flash-Lite', 0.1, 0.4],
    'gemini-3.8-flash': ['Gemini 3.8 Flash', early ? 0.75 : 1.5, early ? 3.75 : 7.5],
    'gemini-3.6-flash': ['Gemini 3.6 Flash', early ? 0.75 : 1.5, early ? 3.75 : 7.5],
    'gemini-3.5-flash-lite': ['Gemini 3.5 Flash-Lite', 0.3, 2.5],
    'gemini-3.1-flash-lite': ['Gemini 3.1 Flash-Lite', 0.25, 1.5],
    'gemini-3.1-pro-preview': ['Gemini 3.1 Pro', 2, 12],
    'gemini-4-hydrogen': ['Gemini 4 Hydrogen', 1.5, 7.5],
    'gemini-4-neon': ['Gemini 4 Neon', 3, 15],
    'gemini-4-carbon': ['Gemini 4 Carbon', 4, 20],
  };
  const [name, inPerM, outPerM] = PRICES[model] || [model.replace(/^gemini-/, 'Gemini ').replace(/-/g, ' '), 1.5, 7.5];
  const search = /^(on|true|1|yes)$/i.test(process.env.GEMINI_SEARCH || '');
  return { tier: 'gemini', provider: 'google', label: search ? 'Google Search' : 'Gemini', model, name: search ? name : `${name} + Haiku search`, inPerM, outPerM, blurb: search ? `Google Search · $${inPerM} / $${outPerM} per M tokens` : 'Gemini (free) reads your files; every web search runs on Haiku, the cheapest model with search' };
}

/** What one grounded Gemini call costs in search fees (paid tier): Gemini 3+ bills each search
 *  query ($14 / 1,000 after 5,000 free a month); Gemini 2.5 bills each grounded prompt ($35 / 1,000 after the free daily allowance). */
export function geminiSearchUsd(model: string, queries: number) {
  if (!queries) return 0;
  return /^gemini-2\./.test(model) ? 0.035 : queries * 0.014;
}


export const WEB_SEARCH_USD = 0.01; // $10 per 1,000 searches, any model

const geminiOn = () => Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_KEY || process.env.GOOGLE_GEMINI_API_KEY);
/** A tier that can be used right now (Gemini only once its key is set). */
/** The tier that does steps needing a web search. Gemini without Google Search hands those
 *  to Haiku, Anthropic's cheapest model with web search. */
export function searchTierFor(tier: Tier): Tier {
  return TIERS[tier].provider === 'google' && !/^(on|true|1|yes)$/i.test(process.env.GEMINI_SEARCH || '') ? 'cheap' : tier;
}

export const isTier = (t: unknown): t is Tier => t === 'cheap' || t === 'moderate' || t === 'premium' || (t === 'gemini' && geminiOn());

/** Tier used when the picker is hidden (public launch). Set DEFAULT_MODEL_TIER in Vercel. */
export const defaultTier = (): Tier => (isTier(process.env.DEFAULT_MODEL_TIER) ? (process.env.DEFAULT_MODEL_TIER as Tier) : 'cheap');

/** Public, client-safe description of the tiers. */
export const tierList = () =>
  (Object.values(TIERS) as TierInfo[]).filter((t) => isTier(t.tier)).map(({ tier, label, name, blurb }) => ({ tier, label, name, blurb }));
