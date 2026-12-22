import { normName } from './line';
import { confirmedPeople, type Conversation, type Person } from './types';

type Who = { name: string; years?: string };
const is = (p: Who, t: Who) => p.name === t.name && (t.years == null || (p.years || '') === (t.years || ''));

/** Two entries in a family's tree are the same person. The kept name is the only one shown from now on;
 *  the other is remembered quietly (aka) so searches recognise it and never offer that person again. */
export function mergeInto(conv: Conversation, keepRef: Who, dropRef: Who): boolean {
  const tree = confirmedPeople(conv.messages);
  // Dates can be written differently in the page and in the saved family, so fall back to the name alone.
  const keep = tree.find((p) => is(p, keepRef)) || tree.find((p) => p.name === keepRef.name);
  const drop = tree.find((p) => is(p, dropRef) && p !== keep) || tree.find((p) => p.name === dropRef.name && p !== keep);
  if (!keep) return false;
  // Already one person in the saved family (the page was showing an out-of-date copy): nothing left to do.
  if (!drop) return keepRef.name === dropRef.name || tree.every((p) => p.name !== dropRef.name);
  const aka = [...new Set([...(keep.aka || []), drop.name, ...(drop.aka || [])])].filter((n) => n !== keep.name);
  const real = (y?: string) => !!y && /\d{4}/.test(y);
  const nYears = (y?: string) => (y || '').match(/\d{4}/g)?.length || 0;
  // What the kept entry lacks is taken from the other one.
  const fill = (p: Person): Person => ({
    ...p,
    aka,
    // The fuller dates win ("1891–c.1946" over "–1946").
    years: nYears(drop.years) > nYears(p.years) ? drop.years : real(p.years) ? p.years : real(drop.years) ? drop.years : p.years,
    rel: p.rel || drop.rel,
    of: p.of || drop.of,
    of_pid: p.of_pid || drop.of_pid,
    relation: p.relation || drop.relation,
    details: p.details || drop.details,
    side: p.side && drop.side ? true : undefined,
    interest: Math.max(p.interest ?? 0, drop.interest ?? 0) || undefined,
  });
  const relink = (p: Person): Person => ((p.of || '') === drop.name ? { ...p, of: keep.name, of_pid: keep.pid, relation: p.relation?.split(drop.name).join(keep.name) } : p);
  for (const m of conv.messages) {
    if (m.batch) m.batch.kept = m.batch.kept.filter((p) => !is(p, drop)).map((p) => (is(p, keep) ? fill(p) : relink(p)));
    if (m.pick) {
      if (is(m.pick, drop)) delete m.pick;
      else m.pick = is(m.pick, keep) ? fill(m.pick) : relink(m.pick);
    }
  }
  return true;
}

/** Anyone in the tree whose name is one of another person's "also known as" names is folded into that person. */
export function absorbAliases(conv: Conversation): number {
  let n = 0;
  for (let guard = 0; guard < 20; guard++) {
    const tree = confirmedPeople(conv.messages);
    let hit = false;
    for (const keep of tree) {
      const drop = tree.find((p) => p !== keep && (keep.aka || []).some((a) => normName(a) === normName(p.name)));
      if (drop && mergeInto(conv, keep, drop)) {
        n++;
        hit = true;
        break;
      }
    }
    if (!hit) break;
  }
  return n;
}
