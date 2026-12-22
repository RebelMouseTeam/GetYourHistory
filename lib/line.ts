// The main line of a family: the person it started with, their ancestors and their descendants.
// Everyone else found along the way is a "side" person: they belong in the tree and in the
// stories, but their own family is not searched unless the family asks for it.

type P = { name: string; rel?: string; of?: string; generation?: number; side?: boolean };
const low = (s = '') => s.toLowerCase().trim();
const SPOUSE = /^(wife|husband|spouse|partner|ex-wife|ex-husband|first wife|second wife|third wife|first husband|second husband|third husband)$/;
const SIDE_REL = /(brother|sister|sibling|uncle|aunt|cousin|nephew|niece|in-law|step|half|godfather|godmother|friend|fianc)/;

/** Is this newly found person off the main line? `tree` is everyone confirmed, `others` everyone else found so far. */
export function isSidePerson(c: P, tree: P[], others: P[] = []): boolean {
  const rel = low(c.rel);
  if (!rel || !c.of) return false;
  const of = tree.find((p) => low(p.name) === low(c.of));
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
