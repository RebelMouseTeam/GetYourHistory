export interface AnswerMeta {
  tier: string;
  model: string;
  modelName: string;
  cost: number; // USD for this answer
  searches: number;
  seconds: number;
  inputTokens: number;
  outputTokens: number;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  at: string; // ISO time
  meta?: AnswerMeta;
  /** Set when this user message is a tapped (confirmed) match — free, not counted as a question. */
  pick?: { n: number; name: string; years?: string; relation?: string };
}

/** Free match taps allowed per family, as a cost safety net. */
export const MAX_FREE_PICKS = 25;

export interface Conversation {
  id: string;
  visitor_id: string;
  created_at: string;
  updated_at: string;
  title: string;
  messages: ChatMessage[];
  cost_usd: number;
}

export interface Visitor {
  id: string;
  created_at: string;
  questions_used: number;
  questions_purchased: number; // paid packs + tester top-ups
}

export const FREE_QUESTIONS = 5;
export const PACK_SIZE = 10;
export const PACK_PRICE = 9.99;

export interface Quota {
  used: number;
  limit: number;
  remaining: number;
  free: number;
}

export function quotaOf(v: Visitor): Quota {
  const limit = FREE_QUESTIONS + v.questions_purchased;
  return { used: v.questions_used, limit, remaining: Math.max(0, limit - v.questions_used), free: FREE_QUESTIONS };
}
