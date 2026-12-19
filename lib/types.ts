export interface AnswerMeta {
  tier: string;
  model: string;
  modelName: string;
  cost: number; // USD for this answer
  searches: number;
  seconds: number;
  inputTokens: number;
  outputTokens: number;
  searchWidget?: string; // Google Search suggestions HTML (shown under Gemini answers, required by Google)
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  at: string; // ISO time
  meta?: AnswerMeta;
  /** Set when this user message is a tapped (confirmed) match — free, not counted as a question. */
  pick?: Person;
  /** Set when this user message submits a reviewed list of relatives — free. */
  batch?: { kept: Person[]; removed: string[] };
  /** Assistant answer served from our own archive (free). */
  archive?: boolean;
  /** User asked to search the web even though the archive had matches. */
  web?: boolean;
  /** Files the visitor uploaded (read by AI / imported); originals aren't kept. */
  uploads?: { id?: string; name: string; kind: string; title: string; thumb?: boolean }[];
}

/** A person the visitor confirmed as family. generation: 0 = the first person, -1 parents, -2 grandparents, +1 children. */
export interface Person {
  n: number;
  name: string;
  years?: string;
  relation?: string;
  generation?: number;
  details?: string;
  source?: string;
  pid?: string; // archive id
  rel?: string;
  of?: string;
  of_pid?: string;
  interest?: number;
  stories?: number;
}

/** Everyone confirmed in a family, in the order they were confirmed. */
export function confirmedPeople(messages: ChatMessage[]): Person[] {
  const out: Person[] = [];
  const seen = new Set<string>();
  const add = (p: Person) => {
    const key = p.pid && !p.pid.startsWith('tmp_') ? p.pid : `${p.name.toLowerCase().replace(/[^a-z]/g, '')}|${(p.years || '').replace(/\D/g, '').slice(0, 4)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(p);
  };
  for (const m of messages) {
    if (m.pick) add({ ...m.pick, generation: m.pick.generation ?? 0 });
    if (m.batch) m.batch.kept.forEach(add);
  }
  return out;
}

/** "Ready" = enough for a great family document and video. */
export const READY_PEOPLE = 10;
export const READY_GENERATIONS = 3;

/** Free match taps allowed per family, as a cost safety net. */
export const MAX_FREE_PICKS = 25; // free confirm rounds (single taps + submits) per family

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
