'use client';
import { Fragment, useState } from 'react';
import type React from 'react';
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

export default function FamilyTree({ people, pending, onAdd, onEdit, onAgain, onMerge, busy }: { people: Person[]; pending: Candidate[]; onAdd?: (question: string) => void; onEdit?: (p: Person) => void; onAgain?: (p: Person) => void; onMerge?: (keep: Person, drop: Person) => void; busy?: boolean }) {
  const [mergeFrom, setMergeFrom] = useState<string | null>(null); // key of the first entry of a merge
  const [mergeWith, setMergeWith] = useState<string | null>(null);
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
  // ---- Parent → child structure, from each person's "rel of X" ----
  const byName = new Map(nodes.map((n) => [fold(n.name), n]));
  const parents = new Map<string, Set<string>>(); // child key → parent keys
  const spouses = new Map<string, Set<string>>();
  const addTo = (m: Map<string, Set<string>>, k: string, v: string) => (m.get(k) || m.set(k, new Set()).get(k)!).add(v);
  const siblings: [Node, Node][] = [];
  const parentRel = new Map<string, string>(); // "child|parent" → father / mother / parent
  for (const n of nodes) {
    const x = n.of ? byName.get(fold(n.of)) : undefined;
    const r = (n.rel || '').toLowerCase();
    if (!x || x === n) continue;
    if (['father', 'mother', 'parent'].includes(r)) (addTo(parents, x.key, n.key), parentRel.set(`${x.key}|${n.key}`, r));
    else if (['son', 'daughter', 'child'].includes(r)) addTo(parents, n.key, x.key);
    else if (SPOUSE.has(r)) (addTo(spouses, n.key, x.key), addTo(spouses, x.key, n.key));
    else if (['brother', 'sister', 'sibling'].includes(r)) siblings.push([n, x]);
  }
  for (let pass = 0; pass < 3; pass++)
    for (const [n, x] of siblings)
      for (const pk of parents.get(x.key) || []) {
        addTo(parents, n.key, pk);
        const r = parentRel.get(`${x.key}|${pk}`);
        if (r) parentRel.set(`${n.key}|${pk}`, r);
      }
  // Two parents of the same child are a couple.
  // (Not two fathers or two mothers: that's conflicting records, not a couple.)
  for (const [child, ps] of parents) {
    const l = [...ps];
    for (const a of l) for (const b of l) {
      const ra = parentRel.get(`${child}|${a}`), rb = parentRel.get(`${child}|${b}`);
      if (a !== b && !(ra && ra === rb && ra !== 'parent')) addTo(spouses, a, b);
    }
  }
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const birthYear = (n: Node) => Number((n.years || '').match(/\d{4}/)?.[0] || 9999);
  const sortNodes = (l: Node[]) => l.sort((a, b) => a.generation - b.generation || birthYear(a) - birthYear(b));
  const placed = new Set<string>();
  // Siblings with no parents in the tree sit next to their brother or sister.
  const sibOf = new Map(siblings.filter(([n]) => !parents.get(n.key)?.size).map(([n, x]) => [n.key, x.key]));
  const isRoot = (n: Node) => !parents.get(n.key)?.size && !sibOf.has(n.key) && ![...(spouses.get(n.key) || [])].some((k) => parents.get(k)?.size);
  const roots = sortNodes(nodes.filter(isRoot)).filter((n, i, all) => !all.slice(0, i).some((m) => spouses.get(m.key)?.has(n.key)));
  const childrenOf = (unit: string[]) => sortNodes(nodes.filter((c) => !placed.has(c.key) && unit.some((k) => parents.get(c.key)?.has(k))));

  const chip = (n: Node) => {
    const inner = (
      <>
        <span className="block text-xs font-semibold truncate">{n.confirmed ? '' : '? '}{n.name}</span>
        <span className="block text-[10px] text-ivory/60 truncate">{[n.years, rowTitle(n.generation)].filter(Boolean).join(' · ')}</span>
      </>
    );
    const cls = `block max-w-[12rem] rounded px-2 py-1 text-left leading-tight ${n.confirmed ? `border ${sel === n.key ? 'border-white bg-goldlight/35 ring-2 ring-goldlight' : 'border-goldlight bg-goldlight/15'} text-ivory` : 'border border-dashed border-ivory/40 text-ivory/70'}`;
    return n.confirmed && onAdd ? (
      <button onClick={() => { if (mergeFrom && mergeFrom !== n.key) return setMergeWith(n.key); setMergeFrom(null); setMergeWith(null); setSel(sel === n.key ? null : n.key); reset(); }} className={`${cls} hover:bg-goldlight/30 ${mergeFrom && mergeFrom !== n.key ? 'ring-1 ring-rose' : ''}`} aria-label={`Add parents or children of ${n.name}`}>{inner}</button>
    ) : (
      <div className={cls}>{inner}</div>
    );
  };

  /** One person, their spouse(s) beside them, and their children indented below with a line. */
  const branch = (n: Node): React.ReactNode => {
    if (placed.has(n.key)) return null;
    placed.add(n.key);
    const partners = [...(spouses.get(n.key) || [])].map((k) => byKey.get(k)!).filter((m) => m && !placed.has(m.key));
    partners.forEach((m) => placed.add(m.key));
    const sibs = sortNodes(nodes.filter((m) => sibOf.get(m.key) === n.key && !placed.has(m.key)));
    const unit = [n.key, ...partners.map((m) => m.key)];
    const kids = childrenOf(unit);
    // Children already shown elsewhere (e.g. beside the person they married): point to them.
    const elsewhere = nodes.filter((c) => placed.has(c.key) && !unit.includes(c.key) && unit.some((k) => parents.get(c.key)?.has(k)));
    return (
      <Fragment key={n.key}>
        <li className="my-1">
          <div className="flex flex-wrap items-center gap-1">
            {chip(n)}
            {partners.map((m) => (
              <span key={m.key} className="flex items-center gap-1">
                <span className="text-goldlight text-xs" aria-label="married to">⚭</span>
                {chip(m)}
              </span>
            ))}
          </div>
          {kids.length + elsewhere.length > 0 && (
            <ul className="ml-3 pl-3 border-l border-gold/50">
              {kids.map((c) => branch(c))}
              {elsewhere.map((c) => (
                <li key={`ref${c.key}`} className="my-1 text-[11px] text-goldlight/80 italic">↗ {c.name} — shown with their spouse</li>
              ))}
            </ul>
          )}
        </li>
        {sibs.map((m) => branch(m))}
      </Fragment>
    );
  };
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
      <ul className="text-left">
        {roots.map((n) => branch(n))}
        {/* anyone not reached above (e.g. a cousin with no link in the tree) */}
        {sortNodes(nodes.filter((n) => !placed.has(n.key))).map((n) => branch(n))}
      </ul>
      {mergeFrom && (() => {
        const person = (k: string | null) => { const n = nodes.find((x) => x.key === k); return n ? people.find((x) => x.name === n.name && (x.years || '') === (n.years || '')) : undefined; };
        const a = person(mergeFrom);
        const b = person(mergeWith);
        if (!a) return null;
        const pick = (keep: Person, drop: Person) => { onMerge?.(keep, drop); setMergeFrom(null); setMergeWith(null); setSel(null); };
        return (
          <div className="mt-3 rounded border border-rose bg-white/5 p-3 text-sm text-ivory">
            {!b ? (
              <p>Tap the other entry that is the same person as <strong className="text-goldlight">{a.name}</strong>.</p>
            ) : (
              <>
                <p className="mb-2">These are the same person. Which name should we use?</p>
                <div className="grid gap-2">
                  <button onClick={() => pick(a, b)} className="px-3 py-2.5 rounded bg-wine text-cream font-semibold text-left">{a.name}</button>
                  <button onClick={() => pick(b, a)} className="px-3 py-2.5 rounded bg-wine text-cream font-semibold text-left">{b.name}</button>
                </div>
                <p className="mt-2 text-xs text-ivory/70">Everything found for both is kept under that one name. The other name won’t be shown again.</p>
              </>
            )}
            <button onClick={() => { setMergeFrom(null); setMergeWith(null); }} className="mt-2 text-goldlight underline">Cancel</button>
          </div>
        );
      })()}
      {chosen && onAdd && !mergeFrom && (
        <div className="mt-3 rounded border border-goldlight bg-white/5 p-3">
          <p className="text-sm text-ivory mb-2">
            Add a relative of <strong className="text-goldlight">{chosen.name}</strong>:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {onEdit && (
              <button onClick={() => { const p = people.find((x) => x.name === chosen.name && (x.years || '') === (chosen.years || '')); if (p) onEdit(p); }} className="px-3 py-1 rounded-full text-sm border border-goldlight bg-goldlight/15 text-cream font-semibold">
                ✎ Fix a detail
              </button>
            )}
            {onAgain && (
              <button disabled={busy} onClick={() => { const p = people.find((x) => x.name === chosen.name && (x.years || '') === (chosen.years || '')); if (p) onAgain(p); }} className="px-3 py-1 rounded-full text-sm border border-goldlight bg-goldlight/15 text-cream font-semibold disabled:opacity-50">
                🔎 Search again for parents
              </button>
            )}
            {onMerge && nodes.filter((n) => n.confirmed).length > 1 && (
              <button onClick={() => { setMergeFrom(chosen.key); setMergeWith(null); }} className="px-3 py-1 rounded-full text-sm border border-goldlight bg-goldlight/15 text-cream font-semibold">
                ⇄ Same person as…
              </button>
            )}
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
