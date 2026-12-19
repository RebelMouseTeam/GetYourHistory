// Model tiers for the historian. Prices are USD per million tokens (Anthropic
// pricing page, Dec 2026). IDs can be overridden in Vercel if Anthropic renames them.

export type Tier = 'cheap' | 'moderate' | 'premium' | 'gemini' | 'gemini_search';

export interface TierInfo {
  tier: Tier;
  provider: 'anthropic' | 'google';
  search?: boolean; // Gemini only: Google Search grounding on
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
  // Google Gemini (needs GEMINI_API_KEY). The picker's "Gemini" option uses Flash-Lite (no search)
  // for everything except searching the records for people and relatives, which runs on a Gemini
  // model with Grounding with Google Search (needs a billed Google project). MODEL_GEMINI and
  // MODEL_GEMINI_SEARCH override the two models.
  gemini: geminiTier('gemini', process.env.MODEL_GEMINI || 'gemini-3.5-flash-lite', false),
  gemini_search: geminiTier('gemini_search', process.env.MODEL_GEMINI_SEARCH || 'gemini-3.5-flash', true),
};

function geminiTier(tier: Tier, model: string, search: boolean): TierInfo {
  const early = Date.now() < Date.UTC(2027, 0, 1);
  const PRICES: Record<string, [string, number, number]> = {
    'gemini-2.5-flash-lite': ['Gemini 2.5 Flash-Lite', 0.1, 0.4],
    'gemini-3.8-flash': ['Gemini 3.8 Flash', early ? 0.75 : 1.5, early ? 3.75 : 7.5],
    'gemini-3.6-flash': ['Gemini 3.6 Flash', early ? 0.75 : 1.5, early ? 3.75 : 7.5],
    'gemini-3.5-flash-lite': ['Gemini 3.5 Flash-Lite', 0.3, 2.5],
    'gemini-3.5-flash': ['Gemini 3.5 Flash', early ? 0.75 : 1.5, early ? 3.75 : 7.5], // not on Google's price page yet: priced like 3.6 Flash
    'gemini-3.1-flash-lite': ['Gemini 3.1 Flash-Lite', 0.25, 1.5],
    'gemini-3.1-pro-preview': ['Gemini 3.1 Pro', 2, 12],
    'gemini-4-hydrogen': ['Gemini 4 Hydrogen', 1.5, 7.5],
    'gemini-4-neon': ['Gemini 4 Neon', 3, 15],
    'gemini-4-carbon': ['Gemini 4 Carbon', 4, 20],
  };
  const [name, inPerM, outPerM] = PRICES[model] || [model.replace(/^gemini-/, 'Gemini ').replace(/-/g, ' '), 1.5, 7.5];
  return search
    ? { tier, provider: 'google', search, label: 'Gemini search', model, name: `${name} + Google Search`, inPerM, outPerM, blurb: `Google Search · $${inPerM} / $${outPerM} per M tokens` }
    : { tier, provider: 'google', search, label: 'Gemini', model, name, inPerM, outPerM, blurb: 'Flash-Lite answers and reads files; record searches run on Gemini Flash with Google Search' };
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
/** The tier that searches the records for people and relatives: Gemini hands those searches to
 *  its Google Search model; Claude tiers search themselves. */
export function searchTierFor(tier: Tier): Tier {
  return tier === 'gemini' ? 'gemini_search' : tier;
}

export const isTier = (t: unknown): t is Tier => t === 'cheap' || t === 'moderate' || t === 'premium' || (t === 'gemini' && geminiOn()); // gemini_search is internal: used only for record searches

/** Tier used when the picker is hidden (public launch). Set DEFAULT_MODEL_TIER in Vercel. */
export const defaultTier = (): Tier => (isTier(process.env.DEFAULT_MODEL_TIER) ? (process.env.DEFAULT_MODEL_TIER as Tier) : 'cheap');

/** Public, client-safe description of the tiers. */
export const tierList = () =>
  (Object.values(TIERS) as TierInfo[]).filter((t) => isTier(t.tier)).map(({ tier, label, name, blurb }) => ({ tier, label, name, blurb }));
