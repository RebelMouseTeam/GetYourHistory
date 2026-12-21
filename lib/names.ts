// Name, date and place normalisation + the duplicate matcher used by the people archive.
// Shared by AI research results and GEDCOM imports so both merge the same way.

const SUFFIX = /\b(jr|sr|ii|iii|iv|v|esq|dr|rev|capt|col|sgt|mrs|mr|miss|ms)\b\.?/gi;
// Letters after a name ("Frank Berry, MD", "John Smith Jr.") are not part of it — and not a "Surname, Given" form.
const POSTNOMINAL = /,?\s+(m\.?d|ph\.?d|d\.?d\.?s|d\.?o|d\.?v\.?m|r\.?n|j\.?d|esq|jr|sr|ii|iii|iv)\.?\s*$/i;

export function fold(s: string) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, ' ')
    .replace(/['-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ParsedName {
  full: string;
  given: string;
  surname: string;
  maiden?: string;
  givenKey: string; // folded given names
  surnameKey: string; // folded surname
  maidenKey?: string;
}

/**
 * "Ruth (Becker) Miller" → given Ruth, surname Miller, maiden Becker.
 * GEDCOM "Ruth /Miller/" → surname between slashes. "Miller, Ruth" also works.
 */
export function parseName(raw: string, gedSurname?: string): ParsedName {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 2 && POSTNOMINAL.test(s) && s.replace(POSTNOMINAL, '').trim().includes(' '); i++) s = s.replace(POSTNOMINAL, '').trim();
  let maiden: string | undefined;
  const paren = s.match(/\(([^)]+)\)/);
  if (paren) {
    maiden = paren[1].replace(/^(née|nee|born)\s+/i, '').trim();
    s = s.replace(paren[0], ' ').replace(/\s+/g, ' ').trim();
  }
  const nee = s.match(/\b(?:née|nee)\s+([A-Za-zÀ-ÿ'-]+)/i);
  if (nee) {
    maiden = nee[1];
    s = s.replace(nee[0], ' ').replace(/\s+/g, ' ').trim();
  }
  let given = '';
  let surname = '';
  const slash = s.match(/^(.*?)\/([^/]*)\/(.*)$/);
  if (gedSurname !== undefined || slash) {
    surname = (gedSurname ?? slash?.[2] ?? '').trim();
    given = slash ? `${slash[1]} ${slash[3]}`.replace(/\s+/g, ' ').trim() : s.replace(surname, '').trim();
  } else if (s.includes(',')) {
    const [a, b] = s.split(',', 2);
    surname = a.trim();
    given = b.trim();
  } else {
    const parts = s.replace(SUFFIX, '').replace(/\s+/g, ' ').trim().split(' ');
    surname = parts.length > 1 ? parts.pop()! : '';
    given = parts.join(' ');
  }
  given = given.replace(SUFFIX, '').replace(/\s+/g, ' ').trim();
  const full = [given, maiden ? `(${maiden})` : '', surname].filter(Boolean).join(' ');
  return {
    full: full || s,
    given,
    surname,
    maiden,
    givenKey: fold(given),
    surnameKey: fold(surname).replace(/\s/g, ''),
    maidenKey: maiden ? fold(maiden).replace(/\s/g, '') : undefined,
  };
}

/** "1920–1990", "b. 1947", "c. 1868 - 1931", "d. 1931" → birth/death years. */
export function parseYears(years?: string): { birth?: number; death?: number } {
  if (!years) return {};
  const nums = (years.match(/\b(1[0-9]{3}|20[0-9]{2})\b/g) || []).map(Number);
  if (!nums.length) return {};
  if (/^\s*(d\.|died|death)/i.test(years)) return { death: nums[0] };
  return { birth: nums[0], death: nums[1] };
}

/** First 4-digit year in a GEDCOM-style date ("ABT 12 MAR 1868", "BET 1860 AND 1870"). */
export function yearOf(date?: string): number | undefined {
  const m = date?.match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return m ? Number(m[1]) : undefined;
}

export const placeTokens = (p?: string) =>
  new Set(
    fold(p || '')
      .split(' ')
      .filter((w) => w.length > 2 && !['county', 'the', 'and', 'usa', 'united', 'states', 'of'].includes(w)),
  );

export interface MatchablePerson {
  given_names?: string | null;
  surname?: string | null;
  given_key?: string | null;
  surname_key?: string | null;
  maiden_key?: string | null;
  birth_year?: number | null;
  death_year?: number | null;
  birth_place?: string | null;
  death_place?: string | null;
  sex?: string | null;
}

/**
 * How likely two records are the same person (0–100). ≥ 70 = treat as the same person.
 * Requires the same surname (or maiden name) and a compatible first name; years that
 * disagree by more than 2 rule a match out.
 */
export function matchScore(a: MatchablePerson, b: MatchablePerson): number {
  const surA = new Set([a.surname_key, a.maiden_key].filter(Boolean) as string[]);
  const surB = [b.surname_key, b.maiden_key].filter(Boolean) as string[];
  if (!surB.some((s) => surA.has(s))) return 0;
  const gA = (a.given_key || '').split(' ').filter(Boolean);
  const gB = (b.given_key || '').split(' ').filter(Boolean);
  if (!gA.length || !gB.length) return 0;
  let score = 0;
  if (gA[0] === gB[0]) score += 40;
  else if (gA[0][0] === gB[0][0] && (gA[0].length === 1 || gB[0].length === 1)) score += 25; // initial
  // Goes by their middle name: one person's FIRST name is the other's middle name (John William ~ William).
  // A shared middle word alone isn't enough — in Spanish names it's often the father's surname
  // (Dolores Ainza Grijalva vs Emilia Ainza Grijalva are sisters, not one person).
  else if (gB.slice(1).includes(gA[0]) || gA.slice(1).includes(gB[0])) score += 25;
  else return 0;
  if (a.sex && b.sex && a.sex !== 'U' && b.sex !== 'U' && a.sex !== b.sex) return 0;
  const yr = (x?: number | null, y?: number | null, w = 30) => {
    if (!x || !y) return 0;
    const d = Math.abs(x - y);
    return d === 0 ? w : d <= 1 ? w - 5 : d <= 2 ? w - 15 : -100;
  };
  score += yr(a.birth_year, b.birth_year, 35);
  score += yr(a.death_year, b.death_year, 20);
  const pa = placeTokens(`${a.birth_place || ''} ${a.death_place || ''}`);
  const pb = placeTokens(`${b.birth_place || ''} ${b.death_place || ''}`);
  if ([...pa].some((w) => pb.has(w))) score += 15;
  if (gA.length > 1 && gB.length > 1 && gA[1] === gB[1]) score += 10;
  if (!a.birth_year && !b.birth_year && !a.death_year && !b.death_year) score -= 20; // names alone are weak
  return Math.max(0, Math.min(100, score));
}

export const SAME_PERSON = 70;
