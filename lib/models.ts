// Model tiers for the historian. Prices are USD per million tokens (Anthropic
// pricing page, Dec 2026). IDs can be overridden in Vercel if Anthropic renames them.

export type Tier = 'cheap' | 'moderate' | 'premium';

export interface TierInfo {
  tier: Tier;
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
    label: 'Cheap',
    model: process.env.MODEL_CHEAP || 'claude-haiku-5-5',
    name: 'Haiku 5.5',
    inPerM: 0.1,
    outPerM: 0.5,
    blurb: '$0.10 / $0.50 per M tokens',
  },
  moderate: {
    tier: 'moderate',
    label: 'Moderate',
    model: process.env.MODEL_MODERATE || 'claude-sonnet-5-5',
    name: 'Sonnet 5.5',
    inPerM: 2,
    outPerM: 10,
    blurb: '$2 / $10 per M tokens',
  },
  premium: {
    tier: 'premium',
    label: 'Premium',
    model: process.env.MODEL_PREMIUM || 'claude-opus-5-5',
    name: 'Opus 5.5',
    inPerM: 4,
    outPerM: 20,
    blurb: '$4 / $20 per M tokens',
  },
};

export const WEB_SEARCH_USD = 0.01; // $10 per 1,000 searches, any model

export const isTier = (t: unknown): t is Tier => t === 'cheap' || t === 'moderate' || t === 'premium';

/** Tier used when the picker is hidden (public launch). Set DEFAULT_MODEL_TIER in Vercel. */
export const defaultTier = (): Tier => (isTier(process.env.DEFAULT_MODEL_TIER) ? (process.env.DEFAULT_MODEL_TIER as Tier) : 'cheap');

/** Public, client-safe description of the tiers. */
export const tierList = () =>
  (Object.values(TIERS) as TierInfo[]).map(({ tier, label, name, blurb }) => ({ tier, label, name, blurb }));
