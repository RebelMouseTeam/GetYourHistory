// Parses the structured blocks the historian puts in its answers. Shared by the
// server (to store candidates) and the browser (to render clickable cards while streaming).

export interface Candidate {
  name: string;
  years?: string;
  details?: string;
  source?: string;
}

export interface ParsedAnswer {
  text: string; // prose with the blocks removed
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
  let followups: string[] = [];
  let text = content.replace(FENCE, (_m, kind: string, body: string) => {
    const v = safeJson<unknown>(body);
    if (kind === 'candidates' && Array.isArray(v)) {
      candidates = (v as Candidate[])
        .filter((c) => c && typeof c.name === 'string' && c.name.trim())
        .slice(0, 10)
        .map((c) => ({
          name: String(c.name).slice(0, 120),
          years: c.years ? String(c.years).slice(0, 40) : undefined,
          details: c.details ? String(c.details).slice(0, 400) : undefined,
          source: typeof c.source === 'string' && /^https?:\/\//.test(c.source) ? c.source : undefined,
        }));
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
  return { text: text.trim(), candidates, followups, pending };
}

/** What we send to the historian when someone taps (or types) a candidate number. */
export function pickMessage(n: number, c: Candidate) {
  const who = `${c.name}${c.years ? ` (${c.years})` : ''}`;
  return `That's #${n}: ${who}.${c.details ? ` ${c.details}` : ''} Please research this person and their family.`;
}
