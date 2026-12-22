// The main line of a family: the person it started with, their ancestors and their descendants.
// Everyone else found along the way is a "side" person: they belong in the tree and in the
// stories, but their own family is not searched unless the family asks for it.

/** A name as people are matched on it: no titles, letters after the name, brackets or punctuation. */
export function normName(s = ''): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)|".*?"/g, ' ')
    .replace(/[^a-z ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !['md', 'phd', 'dds', 'jr', 'sr', 'ii', 'iii', 'iv', 'dr', 'mr', 'mrs', 'ms', 'rev', 'esq'].includes(w))
    .join(' ');
}

/** Which of `names` does "of X" mean? Exact first, then the same name without titles ("Frank D. Berry" = "Frank D. Berry, MD"),
 *  then a shorter form if only one person fits ("Frank Berry" when there is a single Frank … Berry). */
export function resolveName(of: string | undefined, names: string[]): string | undefined {
  if (!of) return undefined;
  const exact = names.find((n) => n.toLowerCase() === of.toLowerCase());
  if (exact) return exact;
  const want = normName(of);
  if (!want) return undefined;
  const same = names.filter((n) => normName(n) === want);
  if (same.length) return same[0];
  const w = want.split(' ');
  const loose = names.filter((n) => {
    const have = normName(n).split(' ');
    const [a, b] = have.length >= w.length ? [w, have] : [have, w];
    return a.length >= 2 && a.every((x) => b.includes(x));
  });
  return loose.length === 1 ? loose[0] : undefined;
}

type P = { name: string; rel?: string; of?: string; generation?: number; side?: boolean };
const low = (s = '') => s.toLowerCase().trim();
const SPOUSE = /^(wife|husband|spouse|partner|ex-wife|ex-husband|first wife|second wife|third wife|first husband|second husband|third husband)$/;
const SIDE_REL = /(brother|sister|sibling|uncle|aunt|cousin|nephew|niece|in-law|step|half|godfather|godmother|friend|fianc)/;

/** Is this newly found person off the main line? `tree` is everyone confirmed, `others` everyone else found so far. */
export function isSidePerson(c: P, tree: P[], others: P[] = []): boolean {
  const rel = low(c.rel);
  if (!rel || !c.of) return false;
  const ofName = resolveName(c.of, tree.map((p) => p.name));
  const of = tree.find((p) => p.name === ofName);
  // Relatives of a side person are side people too.
  if (of?.side) return true;
  if (SIDE_REL.test(rel)) return true;
  // A child of an ancestor is a brother, sister, aunt or uncle of the line (the direct child is already in the tree).
  if (/^(son|daughter|child)$/.test(rel) && of && (of.generation ?? 0) < 0) return true;
  if (SPOUSE.test(rel) || /wife|husband/.test(rel)) {
    const all = [...tree, ...others];
    // Named somewhere as the mother or father of someone on the line: they are on it.
    if (all.some((p) => /^(son|daughter|child)$/.test(low(p.rel)) && low(p.of) === low(c.name))) return false;
    // Married to someone in the starting generation or above, as their only known spouse: most likely the other parent.
    const spouses = all.filter((p) => (SPOUSE.test(low(p.rel)) || /wife|husband/.test(low(p.rel))) && low(p.of) === low(c.of));
    const names = new Set(spouses.map((p) => low(p.name)).concat(low(c.name)));
    return !(of && (of.generation ?? 0) <= 0 && names.size === 1);
  }
  return false;
}

type TreeP = { name: string; rel?: string; of?: string; generation?: number; side?: boolean; manual?: boolean; living?: boolean; again?: boolean };

/** People the search can look at without being asked: on the direct line, with no parent in the tree,
 *  and not already given a second look. Oldest generation first. */
export function autoTargets<T extends TreeP>(tree: T[], triedAgain: (p: T) => boolean): T[] {
  const same = (a?: string, b?: string) => !!a && !!b && (a.toLowerCase() === b.toLowerCase() || normName(a) === normName(b));
  const noParents = (p: T) =>
    !tree.some((x) => ['father', 'mother', 'parent'].includes((x.rel || '').toLowerCase()) && same(x.of, p.name)) &&
    !(['son', 'daughter', 'child'].includes((p.rel || '').toLowerCase()) && tree.some((x) => same(x.name, p.of)));
  return tree.filter((p) => !p.side && !(p.manual && p.living) && noParents(p) && !triedAgain(p)).sort((a, b) => (a.generation ?? 0) - (b.generation ?? 0));
}
