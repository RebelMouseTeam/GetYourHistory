'use client';
import { useState } from 'react';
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

const ADD = [
  { rel: 'father', label: '+ Father' },
  { rel: 'mother', label: '+ Mother' },
  { rel: 'son', label: '+ Son' },
  { rel: 'daughter', label: '+ Daughter' },
] as const;

/** The question sent to the historian when someone is added by hand. */
export function addQuestion(a: { name: string; born: string; place: string; rel: string; of: string; ofYears?: string }) {
  const facts = [a.born && `born ${/^\d{4}$/.test(a.born.trim()) ? 'about ' : ''}${a.born.trim()}`, a.place.trim() && `in ${a.place.trim()}`].filter(Boolean).join(' ');
  return `Add to my family tree: ${a.name.trim()}${facts ? ` (${facts})` : ''} — the ${a.rel} of ${a.of}${a.ofYears ? ` (${a.ofYears})` : ''}. Please search the records for this person and list the matching people as candidates (with "rel": "${a.rel}" and "of": "${a.of}") so I can confirm the right one, plus any of their own relatives you find.`;
}

export default function FamilyTree({ people, pending, onAdd, busy }: { people: Person[]; pending: Candidate[]; onAdd?: (question: string) => void; busy?: boolean }) {
  const [sel, setSel] = useState<string | null>(null);
  const [rel, setRel] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [born, setBorn] = useState('');
  const [place, setPlace] = useState('');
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
  const chosen = nodes.find((n) => n.key === sel && n.confirmed);
  const reset = () => (setRel(null), setName(''), setBorn(''), setPlace(''));
  const submit = () => {
    if (!chosen || !rel || !name.trim() || !onAdd) return;
    onAdd(addQuestion({ name, born, place, rel, of: chosen.name, ofYears: chosen.years }));
    reset();
    setSel(null);
  };

  return (
    <div className="pt-2">
      <p className="text-center text-xs text-ivory/70 mb-2">
        <span className="inline-block w-3 h-3 align-middle rounded-sm border border-goldlight bg-goldlight/20 mr-1" /> confirmed
        <span className="inline-block w-3 h-3 align-middle rounded-sm border border-dashed border-ivory/50 ml-3 mr-1" /> found — waiting for your ✓ or ✕ below
      </p>
      {onAdd && <p className="text-center text-xs text-goldlight mb-2">Tap a confirmed person to add their parents or children.</p>}
      {gens.map((g, i) => (
        <div key={g}>
          {i > 0 && <div className="mx-auto w-px h-3 bg-gold/50" aria-hidden />}
          <div className="text-center text-[10px] font-display uppercase tracking-[0.2em] text-goldlight/80 mb-1">{rowTitle(g)}</div>
          <ul className="flex flex-wrap justify-center gap-1.5">
            {arrange(nodes.filter((n) => n.generation === g)).map((n) => {
              const inner = (
                <>
                  <span className="block text-xs font-semibold truncate">{n.confirmed ? '' : '? '}{n.name}</span>
                  <span className="block text-[10px] text-ivory/60 truncate">{[n.years, shortRel(n)].filter(Boolean).join(' · ')}</span>
                </>
              );
              const cls = `block w-full max-w-[10.5rem] rounded px-2 py-1 text-left leading-tight ${n.confirmed ? `border ${sel === n.key ? 'border-white bg-goldlight/35 ring-2 ring-goldlight' : 'border-goldlight bg-goldlight/15'} text-ivory` : 'border border-dashed border-ivory/40 text-ivory/70'}`;
              return (
                <li key={n.key} className="max-w-[10.5rem]">
                  {n.confirmed && onAdd ? (
                    <button onClick={() => { setSel(sel === n.key ? null : n.key); reset(); }} className={`${cls} hover:bg-goldlight/30`} aria-label={`Add parents or children of ${n.name}`}>{inner}</button>
                  ) : (
                    <div className={cls}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {chosen && onAdd && (
        <div className="mt-3 rounded border border-goldlight bg-white/5 p-3">
          <p className="text-sm text-ivory mb-2">
            Add a relative of <strong className="text-goldlight">{chosen.name}</strong>:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {ADD.map((a) => (
              <button key={a.rel} onClick={() => setRel(a.rel)} className={`px-3 py-1 rounded-full text-sm border ${rel === a.rel ? 'bg-goldlight text-charcoal border-goldlight font-bold' : 'border-goldlight/60 text-goldlight hover:bg-white/10'}`}>
                {a.label}
              </button>
            ))}
          </div>
          {rel && (
            <div className="mt-3 space-y-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`${rel[0].toUpperCase() + rel.slice(1)}'s full name`} className="w-full rounded px-3 py-2 text-base text-charcoal" autoFocus />
              <div className="flex gap-2">
                <input value={born} onChange={(e) => setBorn(e.target.value)} placeholder="Born (year)" inputMode="numeric" className="w-1/3 min-w-0 rounded px-3 py-2 text-base text-charcoal" />
                <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Where they lived" className="flex-1 min-w-0 rounded px-3 py-2 text-base text-charcoal" />
              </div>
              <div className="flex gap-2">
                <button onClick={submit} disabled={!name.trim() || busy} className="px-4 py-2 rounded bg-goldlight text-charcoal text-sm font-bold disabled:opacity-40">
                  🔍 Search &amp; add
                </button>
                <button onClick={() => { setSel(null); reset(); }} className="px-3 py-2 text-sm text-goldlight underline">Cancel</button>
              </div>
              <p className="text-xs text-ivory/60">I&apos;ll search the records for them and show what I find so you can confirm with ✓. Uses one question.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
