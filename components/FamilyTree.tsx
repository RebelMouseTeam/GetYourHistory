'use client';
import { generationLabel, type Candidate } from '@/lib/blocks';
import type { Person } from '@/lib/types';

// A compact family tree by generation: oldest at the top, children at the bottom.
// Confirmed people are solid; people found but still waiting for ✓/✕ are dashed.

type Node = { key: string; name: string; years?: string; rel?: string; of?: string; generation: number; confirmed: boolean };

const fold = (s = '') => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
const SPOUSE = new Set(['husband', 'wife', 'spouse']);

function rowTitle(g: number) {
  if (g < 0) return generationLabel(-g);
  if (g === 0) return 'Starting generation';
  if (g === 1) return 'Children';
  if (g === 2) return 'Grandchildren';
  return `Generation +${g}`;
}

function shortRel(n: Node) {
  if (!n.rel || !n.of) return '';
  const r = n.rel.toLowerCase();
  const first = n.of.split(/\s+/)[0];
  if (SPOUSE.has(r)) return `⚭ ${first}`;
  if (['son', 'daughter', 'child'].includes(r)) return `child of ${first}`;
  if (['father', 'mother', 'parent'].includes(r)) return `parent of ${first}`;
  if (['brother', 'sister', 'sibling'].includes(r)) return `sibling of ${first}`;
  return `${r} of ${first}`;
}

/** Orders a generation so spouses sit side by side. */
function arrange(row: Node[]): Node[] {
  const out: Node[] = [];
  const used = new Set<string>();
  const byName = new Map(row.map((n) => [fold(n.name), n]));
  for (const n of row) {
    if (used.has(n.key)) continue;
    // If n is a spouse of someone in this row, let that person place them.
    if (n.rel && SPOUSE.has(n.rel) && n.of && byName.has(fold(n.of)) && !used.has(byName.get(fold(n.of))!.key)) continue;
    out.push(n);
    used.add(n.key);
    for (const m of row) if (!used.has(m.key) && m.rel && SPOUSE.has(m.rel) && fold(m.of) === fold(n.name)) (out.push(m), used.add(m.key));
  }
  for (const n of row) if (!used.has(n.key)) out.push(n);
  return out;
}

export default function FamilyTree({ people, pending }: { people: Person[]; pending: Candidate[] }) {
  const nodes: Node[] = [];
  const seen = new Set<string>();
  for (const p of people) {
    const k = fold(p.name) + '|' + (p.years || '').replace(/\D/g, '').slice(0, 4);
    if (seen.has(k)) continue;
    seen.add(k);
    nodes.push({ key: 'c' + k, name: p.name, years: p.years, rel: p.rel, of: p.of, generation: p.generation ?? 0, confirmed: true });
  }
  for (const c of pending) {
    const k = fold(c.name) + '|' + (c.years || '').replace(/\D/g, '').slice(0, 4);
    if (seen.has(k) || c.rejected) continue;
    seen.add(k);
    nodes.push({ key: 'p' + k, name: c.name, years: c.years, rel: c.rel, of: c.of, generation: c.generation ?? 0, confirmed: false });
  }
  const gens = [...new Set(nodes.map((n) => n.generation))].sort((a, b) => a - b);

  return (
    <div className="pt-2">
      <p className="text-center text-xs text-ivory/70 mb-2">
        <span className="inline-block w-3 h-3 align-middle rounded-sm border border-goldlight bg-goldlight/20 mr-1" /> confirmed
        <span className="inline-block w-3 h-3 align-middle rounded-sm border border-dashed border-ivory/50 ml-3 mr-1" /> found — waiting for your ✓ or ✕ below
      </p>
      {gens.map((g, i) => (
        <div key={g}>
          {i > 0 && <div className="mx-auto w-px h-3 bg-gold/50" aria-hidden />}
          <div className="text-center text-[10px] font-display uppercase tracking-[0.2em] text-goldlight/80 mb-1">{rowTitle(g)}</div>
          <ul className="flex flex-wrap justify-center gap-1.5">
            {arrange(nodes.filter((n) => n.generation === g)).map((n) => (
              <li
                key={n.key}
                className={`max-w-[10.5rem] rounded px-2 py-1 text-left leading-tight ${n.confirmed ? 'border border-goldlight bg-goldlight/15 text-ivory' : 'border border-dashed border-ivory/40 text-ivory/70'}`}
              >
                <span className="block text-xs font-semibold truncate">{n.confirmed ? '' : '? '}{n.name}</span>
                <span className="block text-[10px] text-ivory/60 truncate">{[n.years, shortRel(n)].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
