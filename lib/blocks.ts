// Parses the structured blocks the historian puts in its answers. Shared by the
// server (to store candidates) and the browser (to render clickable cards while streaming).

export interface Candidate {
  name: string;
  years?: string;
  relation?: string; // e.g. "Father of Robert James Miller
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
        .slice(0, 15)
        .map((c) => ({
          name: String(c.name).slice(0, 120),
          relation: c.relation ? String(c.relation).slice(0, 80) : undefined,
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

/** The candidate list in the most recent assistant message. */
export function lastCandidates(messages: { role: string; content: string }[]): Candidate[] | null {
  const a = [...messages].reverse().find((m) => m.role === 'assistant');
  return a ? parseAnswer(a.content).candidates : null;
}
