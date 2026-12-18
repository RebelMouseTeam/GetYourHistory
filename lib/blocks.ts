// Parses the structured blocks the historian puts in its answers. Shared by the
// server (to store candidates) and the browser (to render clickable cards while streaming).

export interface Candidate {
  name: string;
  years?: string;
  relation?: string; // e.g. "Father of Robert James Miller"
  generation?: number; // relative to the first confirmed person: -1 parents, -2 grandparents, 0 spouse/siblings, +1 children
  confidence?: 'verified' | 'likely' | 'possible';
  details?: string;
  source?: string;
}

export interface ParsedAnswer {
  text: string; // prose with the blocks removed
  before: string; // prose before the candidates block (cards render here)
  after: string; // prose after it (e.g. Sources)
  candidates: Candidate[] | null;
  followups: string[];
  pending: 'candidates' | 'followups' | null; // a block that is still streaming in
}

const FENCE = /```(candidates|followups)\s*([\s\S]*?)```/g;

function safeJson<T>(s: string): T | null {
  try {
    return JSON.parse(s.trim()) as T;
  } catch {
    return null;
  }
}

export function parseAnswer(content: string): ParsedAnswer {
  let candidates: Candidate[] | null = null;
  const SPLIT = '\u0000CARDS\u0000';
  let followups: string[] = [];
  let text = content.replace(FENCE, (_m, kind: string, body: string) => {
    const v = safeJson<unknown>(body);
    if (kind === 'candidates' && Array.isArray(v)) {
      candidates = (v as Candidate[])
        .filter((c) => c && typeof c.name === 'string' && c.name.trim())
        .slice(0, 25)
        .map((c) => ({
          name: String(c.name).slice(0, 120),
          relation: c.relation ? String(c.relation).slice(0, 80) : undefined,
          generation: Number.isFinite(Number(c.generation)) && c.generation !== null && c.generation !== undefined ? Math.max(-12, Math.min(4, Math.round(Number(c.generation)))) : undefined,
          confidence: c.confidence === 'verified' || c.confidence === 'likely' || c.confidence === 'possible' ? c.confidence : undefined,
          years: c.years ? String(c.years).slice(0, 40) : undefined,
          details: c.details ? String(c.details).slice(0, 400) : undefined,
          source: typeof c.source === 'string' && /^https?:\/\//.test(c.source) ? c.source : undefined,
        }));
      return SPLIT;
    }
    if (kind === 'followups' && Array.isArray(v)) followups = (v as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 4);
    return '';
  });
  // An opening fence without its closing fence = block still streaming.
  let pending: ParsedAnswer['pending'] = null;
  const open = text.match(/```(candidates|followups)[\s\S]*$/);
  if (open) {
    pending = open[1] as 'candidates' | 'followups';
    text = text.slice(0, open.index);
  }
  text = text.replace(/^Tap anyone who belongs.*$/m, '');
  const [before, after = ''] = text.split(SPLIT);
  return { text: text.replace(SPLIT, '').trim(), before: before.trim(), after: after.replace(SPLIT, '').trim(), candidates, followups, pending };
}

/** What we send to the historian when someone taps (or types) a candidate number. */
export function pickMessage(n: number, c: Candidate) {
  const who = `${c.name}${c.years ? ` (${c.years})` : ''}${c.relation ? ` — ${c.relation}` : ''}`;
  return `✓ Confirmed #${n}: ${who}.${c.details ? ` What you found: ${c.details}` : ''}${c.source ? ` Record: ${c.source}` : ''}`;
}

/** What we send when the visitor submits a reviewed list of relatives. */
export function batchMessage(kept: Candidate[], removed: Candidate[]) {
  const line = (c: Candidate) =>
    `- ${c.name}${c.years ? ` (${c.years})` : ''}${c.relation ? ` — ${c.relation}` : ''}${c.generation !== undefined ? ` [generation ${c.generation}]` : ''}${c.details ? `: ${c.details}` : ''}${c.source ? ` Record: ${c.source}` : ''}`;
  return [
    `✓ Confirmed ${kept.length} relative${kept.length === 1 ? '' : 's'}:`,
    ...kept.map(line),
    ...(removed.length ? ['', `✕ Not our family (never list again): ${removed.map((c) => c.name).join('; ')}`] : []),
  ].join('\n');
}

/** Human label for how far back a tree reaches. */
export function generationLabel(back: number) {
  if (back <= 0) return 'Starting generation';
  if (back === 1) return 'Parents';
  if (back === 2) return 'Grandparents';
  if (back === 3) return 'Great-grandparents';
  return `${back - 2}× great-grandparents`;
}

/** The candidate list in the most recent assistant message. */
export function lastCandidates(messages: { role: string; content: string }[]): Candidate[] | null {
  const a = [...messages].reverse().find((m) => m.role === 'assistant');
  return a ? parseAnswer(a.content).candidates : null;
}
