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
  // Google Gemini with Grounding with Google Search (needs GEMINI_API_KEY). Google's price for
  // 3.8 Flash doubles on Jan 1, 2027; set MODEL_GEMINI to try another Gemini model.
  gemini: {
    tier: 'gemini',
    provider: 'google',
    label: 'Google Search',
    model: process.env.MODEL_GEMINI || 'gemini-3.8-flash',
    name: process.env.MODEL_GEMINI ? process.env.MODEL_GEMINI.replace(/^gemini-/, 'Gemini ').replace(/-/g, ' ') : 'Gemini 3.8 Flash',
    inPerM: Date.now() < Date.UTC(2027, 0, 1) ? 0.75 : 1.5,
    outPerM: Date.now() < Date.UTC(2027, 0, 1) ? 3.75 : 7.5,
    blurb: 'Google Search · $0.75 / $3.75 per M tokens',
  },
};

/** Google bills grounded Gemini 3+ calls per search query: 5,000 free a month, then $14 per 1,000. */
export const GEMINI_SEARCH_USD = 0.014;

export const WEB_SEARCH_USD = 0.01; // $10 per 1,000 searches, any model

const geminiOn = () => Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_KEY || process.env.GOOGLE_GEMINI_API_KEY);
/** A tier that can be used right now (Gemini only once its key is set). */
export const isTier = (t: unknown): t is Tier => t === 'cheap' || t === 'moderate' || t === 'premium' || (t === 'gemini' && geminiOn());

/** Tier used when the picker is hidden (public launch). Set DEFAULT_MODEL_TIER in Vercel. */
export const defaultTier = (): Tier => (isTier(process.env.DEFAULT_MODEL_TIER) ? (process.env.DEFAULT_MODEL_TIER as Tier) : 'cheap');

/** Public, client-safe description of the tiers. */
export const tierList = () =>
  (Object.values(TIERS) as TierInfo[]).filter((t) => isTier(t.tier)).map(({ tier, label, name, blurb }) => ({ tier, label, name, blurb }));
