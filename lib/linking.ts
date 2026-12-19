import 'server-only';
import { ArchiveOff, relativesOf } from './archive';
import type { ChatMessage, Person } from './types';

const INVERSE: Record<string, string> = {
  father: 'child', mother: 'child', parent: 'child',
  son: 'parent', daughter: 'parent', child: 'parent',
  husband: 'spouse', wife: 'spouse', spouse: 'spouse',
  brother: 'sibling', sister: 'sibling', sibling: 'sibling',
};

/**
 * People confirmed without a relationship (e.g. picked from an archive list) get one from the
 * archive's links to someone already in the tree, so they land in the right generation.
 * Mutates the messages; returns true if anything changed. Each person is checked once.
 */
export async function linkUnplaced(messages: ChatMessage[]): Promise<boolean> {
  const all: (Person & { linkChecked?: boolean })[] = [];
  for (const m of messages) {
    if (m.pick) all.push(m.pick);
    if (m.batch) all.push(...m.batch.kept);
  }
  if (all.length < 2) return false;
  const root = all[0];
  const byPid = new Map(all.filter((p) => p.pid && !p.pid.startsWith('tmp_')).map((p) => [p.pid!, p]));
  let changed = false;
  for (const p of all) {
    if (p === root || p.rel || p.linkChecked || !p.pid || p.pid.startsWith('tmp_')) continue;
    p.linkChecked = true;
    changed = true;
    try {
      const links = await relativesOf(p.pid);
      // Prefer someone already placed (has a relationship or is the starting person); parents/spouses first.
      const order = ['father', 'mother', 'parent', 'husband', 'wife', 'spouse', 'son', 'daughter', 'child', 'brother', 'sister', 'sibling'];
      const hit = links
        .filter((l) => byPid.has(l.person.id) && byPid.get(l.person.id) !== p)
        .sort((a, b) => Number(!!byPid.get(b.person.id)!.rel || byPid.get(b.person.id) === root) - Number(!!byPid.get(a.person.id)!.rel || byPid.get(a.person.id) === root) || order.indexOf(a.rel) - order.indexOf(b.rel))[0];
      if (!hit) continue;
      const anchor = byPid.get(hit.person.id)!;
      const rel = INVERSE[hit.rel];
      if (!rel) continue;
      p.rel = rel;
      p.of = anchor.name;
      p.of_pid = anchor.pid;
      p.relation = `${rel[0].toUpperCase()}${rel.slice(1)} of ${anchor.name}`;
    } catch (e) {
      if (e instanceof ArchiveOff) return changed;
      console.error('linkUnplaced', e);
    }
  }
  return changed;
}
