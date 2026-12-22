'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type React from 'react';
import { generationLabel, type Candidate } from '@/lib/blocks';
import type { Person } from '@/lib/types';
import { resolveName } from '@/lib/line';

// A compact family tree by generation: oldest at the top, children at the bottom.
// Confirmed people are solid; people found but still waiting for ✓/✕ are dashed.

type Node = { key: string; name: string; years?: string; rel?: string; of?: string; generation: number; confirmed: boolean; side?: boolean };

const fold = (s = '') => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
const SPOUSE = new Set(['husband', 'wife', 'spouse']);

function rowTitle(g: number) {
  if (g < 0) return generationLabel(-g);
  if (g === 0) return 'Starting generation';
  if (g === 1) return 'Children';
  if (g === 2) return 'Grandchildren';
  return `Generation +${g}`;
}

/** "mother of Frank", "wife of Tim": how this person is tied to someone else in the tree. */
function shortRel(n: Node) {
  if (!n.rel || !n.of) return '';
  return `${n.rel.toLowerCase()} of ${n.of.split(/\s+/)[0]}`;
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

/** Someone the family adds by hand from the tree. */
export type TreeAdd = { name: string; born?: string; place?: string; rel: string; of: string; generation: number; living: boolean; nosearch?: boolean };

export default function FamilyTree({ people, pending, focus, onPick, onSelect, onLink, onAdd, onAddManual, onEdit, onAgain, onMerge, busy }: { people: Person[]; pending: Candidate[]; focus?: { name: string; years?: string } | null; onPick?: (c: Candidate) => void; onSelect?: (open: boolean) => void; onLink?: (who: Person, rel: 'father' | 'mother', of: string) => void; onAdd?: (question: string, who: TreeAdd) => void; onAddManual?: (who: TreeAdd) => void; onEdit?: (p: Person) => void; onAgain?: (p: Person) => void; onMerge?: (keep: Person, drop: Person) => void; busy?: boolean }) {
  const [mergeFrom, setMergeFrom] = useState<string | null>(null); // key of the first entry of a merge
  const [mergeWith, setMergeWith] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [rel, setRel] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [born, setBorn] = useState('');
  const [place, setPlace] = useState('');
  const [alive, setAlive] = useState(false);
  // Where a tapped person's panel goes: under the tree (in the page's slot) when there is one.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSlot(document.getElementById('gyh-person-slot'));
    onSelect?.(!!sel || !!mergeFrom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, mergeFrom]);
  const inSlot = (node: React.ReactNode) => (slot ? createPortal(<div className="rounded-lg bg-ink text-cream border border-lilac/70 px-3 pb-3 pt-px">{node}</div>, slot) : node);
  const nodes: Node[] = [];
  const pendingOf = new Map<string, Candidate>();
  const keyOf = (c: { name: string; years?: string }) => fold(c.name) + '|' + (c.years || '').replace(/\D/g, '').slice(0, 4);
  const focusKey = focus ? 'p' + keyOf(focus) : '';
  // Keep the person being confirmed in view inside the tree (without moving the page).
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    // Not on arrival (the page opens at the top); only when the person in hand changes.
    if (first.current) return void (first.current = false);
    const el = root.current?.querySelector<HTMLElement>('[data-focus="1"]');
    if (!el) return;
    const a = el.getBoundingClientRect();
    const box = root.current?.closest<HTMLElement>('[data-tree-scroll]');
    if (box) {
      const b = box.getBoundingClientRect();
      return box.scrollTo({ top: box.scrollTop + (a.top - b.top) - (b.height - a.height) / 2, left: box.scrollLeft + (a.left - b.left) - (b.width - a.width) / 2, behavior: 'smooth' });
    }
    // The tree is the page: bring them into the open space under the card that is pinned at the top.
    const want = Math.round(window.innerHeight * 0.62);
    if (a.top < 300 || a.bottom > window.innerHeight - 24) window.scrollTo({ top: Math.max(0, window.scrollY + a.top - want), behavior: 'smooth' });
    el.closest<HTMLElement>('.overflow-x-auto')?.scrollTo({ left: Math.max(0, el.offsetLeft - 40), behavior: 'smooth' });
  }, [focusKey]);
  const seen = new Set<string>();
  for (const p of people) {
    const k = fold(p.name) + '|' + (p.years || '').replace(/\D/g, '').slice(0, 4);
    if (seen.has(k)) continue;
    seen.add(k);
    nodes.push({ key: 'c' + k, name: p.name, years: p.years, rel: p.rel, of: p.of, generation: p.generation ?? 0, confirmed: true, side: p.side });
  }
  for (const c of pending) {
    const k = fold(c.name) + '|' + (c.years || '').replace(/\D/g, '').slice(0, 4);
    if (seen.has(k) || c.rejected) continue;
    seen.add(k);
    nodes.push({ key: 'p' + k, name: c.name, years: c.years, rel: c.rel, of: c.of, generation: c.generation ?? 0, confirmed: false });
    pendingOf.set('p' + k, c);
  }
  // ---- Parent → child structure, from each person's "rel of X" ----
  const byName = new Map(nodes.map((n) => [fold(n.name), n]));
  const allNames = nodes.map((n) => n.name);
  // "of Frank D. Berry" finds "Frank D. Berry, MD".
  const nodeOf = (of?: string) => (of ? byName.get(fold(of)) || byName.get(fold(resolveName(of, allNames) || '')) : undefined);
  const parents = new Map<string, Set<string>>(); // child key → parent keys
  const spouses = new Map<string, Set<string>>();
  const addTo = (m: Map<string, Set<string>>, k: string, v: string) => (m.get(k) || m.set(k, new Set()).get(k)!).add(v);
  const siblings: [Node, Node][] = [];
  const parentRel = new Map<string, string>(); // "child|parent" → father / mother / parent
  for (const n of nodes) {
    const x = nodeOf(n.of);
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

  const chip = (n: Node, sib = false, tight = false) => {
    const on = n.key === focusKey;
    const inner = (
      <>
        <span className="block text-xs font-semibold truncate">{n.confirmed ? '' : '? '}{n.name}</span>
        <span className={`block text-[10px] truncate ${on ? 'text-white/90' : 'text-ivory/60'}`}>{sib ? [(n.rel || 'sibling').toLowerCase().replace(/^(son|daughter|child)$/, (r) => (r === 'son' ? 'brother' : r === 'daughter' ? 'sister' : 'sibling')), n.years].filter(Boolean).join(' · ') : [n.years, shortRel(n) || rowTitle(n.generation)].filter(Boolean).join(' · ')}</span>
      </>
    );
    const cls = `block ${tight ? 'max-w-[9.5rem]' : 'max-w-[12rem]'} ${sib ? 'rounded-full px-3' : 'rounded px-2'} py-1 text-left leading-tight ${
      n.confirmed
        ? `border ${sel === n.key ? 'border-white bg-goldlight/35 ring-2 ring-goldlight' : n.side ? 'border-goldlight/40 bg-transparent' : 'border-goldlight bg-goldlight/15'} ${n.side ? 'text-ivory/80' : 'text-ivory'}`
        : on
          ? 'border border-rose bg-wine text-white ring-2 ring-rose'
          : 'border border-dashed border-ivory/50 text-ivory/80'
    }`;
    if (n.confirmed && onAdd)
      return (
        <button onClick={() => { if (mergeFrom && mergeFrom !== n.key) return setMergeWith(n.key); setMergeFrom(null); setMergeWith(null); setSel(sel === n.key ? null : n.key); reset(); }} className={`${cls} hover:bg-goldlight/30 ${mergeFrom && mergeFrom !== n.key ? 'ring-1 ring-rose' : ''}`} aria-expanded={sel === n.key} aria-label={`Add parents or children of ${n.name}`}>
          {inner}
        </button>
      );
    const c = pendingOf.get(n.key);
    if (!n.confirmed && onPick && c)
      return (
        <button data-focus={on ? '1' : undefined} onClick={() => { setSel(null); onPick(c); }} className={cls} aria-pressed={on} aria-label={`Check ${n.name}`}>
          {inner}
        </button>
      );
    return <div className={cls}>{inner}</div>;
  };

  // A brother or sister with no family of their own in the tree sits BESIDE their sibling (left to right),
  // so that only parent → child runs top to bottom.
  const SIB = ['brother', 'sister', 'sibling'];
  const hasOwnFamily = (c: Node) => nodes.some((k) => parents.get(k.key)?.has(c.key)) || !!spouses.get(c.key)?.size;
  const besideOnly = (c: Node) => !hasOwnFamily(c) && (c.side || SIB.includes((c.rel || '').toLowerCase()));

  /** One person with their spouse(s) and brothers and sisters beside them, and their children below on a line. */
  const branch = (n: Node, beside: Node[] = []): React.ReactNode => {
    if (placed.has(n.key)) return null;
    placed.add(n.key);
    const partners = [...(spouses.get(n.key) || [])].map((k) => byKey.get(k)!).filter((m) => m && !placed.has(m.key));
    partners.forEach((m) => placed.add(m.key));
    const sibs = sortNodes(nodes.filter((m) => sibOf.get(m.key) === n.key && !placed.has(m.key)));
    const strip = [...beside, ...sibs.filter(besideOnly)].filter((m) => !placed.has(m.key));
    strip.forEach((m) => placed.add(m.key));
    const unit = [n.key, ...partners.map((m) => m.key)];
    const kids = childrenOf(unit);
    // Among the children, the ones who carry the line down are stacked; their leaf brothers and sisters go beside the first of them.
    const down = kids.filter((c) => !besideOnly(c));
    const leaf = down.length ? kids.filter(besideOnly) : [];
    const stacked = down.length ? down : kids;
    // Children already shown elsewhere (e.g. beside the person they married): point to them.
    const elsewhere = nodes.filter((c) => placed.has(c.key) && !unit.includes(c.key) && !strip.includes(c) && unit.some((k) => parents.get(c.key)?.has(k)));
    // A couple who are both recorded as parents of a child below: the line comes down from the two of them.
    const couple = partners.length === 1 && stacked.some((c) => parents.get(c.key)?.has(n.key) && parents.get(c.key)?.has(partners[0].key));
    return (
      <Fragment key={n.key}>
        <li className="relative my-1.5">
          <div className={couple ? 'inline-flex flex-nowrap items-center gap-1' : 'flex flex-wrap items-center gap-1'}>
            {chip(n, false, couple)}
            {partners.map((m) => (
              <span key={m.key} className="flex items-center gap-1">
                <span className="text-goldlight text-xs" aria-label="married to">⚭</span>
                {chip(m, false, couple)}
              </span>
            ))}
          </div>
          {strip.length > 0 && (
            // Brothers and sisters: a row of rounded chips on a dashed line, left to right.
            <div className="mt-1 flex flex-wrap items-center gap-1" aria-label="Brothers and sisters">
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-ivory/60">↔ {strip.length === 1 ? (strip[0].rel || '').toLowerCase() === 'brother' || (strip[0].rel || '').toLowerCase() === 'son' ? 'brother' : (strip[0].rel || '').toLowerCase() === 'sister' || (strip[0].rel || '').toLowerCase() === 'daughter' ? 'sister' : 'sibling' : 'brothers & sisters'}</span>
              {strip.map((m) => (
                <span key={m.key} className="flex items-center gap-1">
                  <span className="w-3 border-t border-dashed border-ivory/50" aria-hidden />
                  {chip(m, true)}
                </span>
              ))}
            </div>
          )}
          {couple && (
            // A bracket under both parents; its left leg carries on down to the children.
            <div className="flex" aria-hidden>
              <div className="ml-4 h-2.5 border-l-2 border-b-2 border-r-2 border-gold/60 rounded-b-md" style={{ width: 'min(11rem, calc(100% - 3rem))' }} />
            </div>
          )}
          {stacked.length + elsewhere.length > 0 && (
            <ul className="ml-4 pl-4 border-l-2 border-gold/60">
              <li className="-mb-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-goldlight/70" aria-hidden>↓ {stacked.length === 1 ? 'child' : 'children'}</li>
              {stacked.map((c, i) => (
                <div key={c.key} className="relative before:absolute before:-left-4 before:top-[1.35rem] before:w-4 before:border-t-2 before:border-gold/60">
                  <ul>{branch(c, i === 0 ? leaf : [])}</ul>
                </div>
              ))}
              {elsewhere.map((c) => (
                <li key={`ref${c.key}`} className="my-1 text-[11px] text-goldlight/80 italic">↗ {c.name} — shown with their spouse</li>
              ))}
            </ul>
          )}
        </li>
        {sibs.filter((m) => !placed.has(m.key)).map((m) => branch(m))}
      </Fragment>
    );
  };
  const chosen = nodes.find((n) => n.key === sel && n.confirmed);
  const reset = () => (setRel(null), setName(''), setBorn(''), setPlace(''), setAlive(false));
  const who = (): TreeAdd | null => {
    if (!chosen || !rel || !name.trim()) return null;
    const down = rel === 'son' || rel === 'daughter';
    return { name: name.trim(), born: born.trim() || undefined, place: place.trim() || undefined, rel, of: chosen.name, generation: chosen.generation + (down ? 1 : -1), living: alive };
  };
  /** Search the records for them (or, for a living relative, add them privately with no search). */
  const submit = () => {
    const w = who();
    if (!w || !chosen || !onAdd) return;
    if (w.living) onAddManual?.(w);
    else onAdd(addQuestion({ name, born, place, rel: w.rel, of: chosen.name, ofYears: chosen.years }), w);
    reset();
    setSel(null);
  };
  const addAsIs = () => {
    const w = who();
    if (!w) return;
    onAddManual?.({ ...w, nosearch: true });
    reset();
    setSel(null);
  };
  const pickRel = (r: string) => {
    // Children of someone still living are usually living too; parents default to "passed away".
    const stillHere = !!chosen && (/living/i.test(chosen.years || '') || /^\D*\d{4}\s*[–-]\s*$/.test(chosen.years || ''));
    setAlive((r === 'son' || r === 'daughter') && stillHere);
    setRel(r);
  };
  const him = rel === 'father' || rel === 'son' ? 'him' : 'her';

  return (
    <div className="pt-2" ref={root}>
      <p className="text-xs text-ivory/70 mb-2">
        <span className="inline-block w-3 h-3 align-middle rounded-sm border border-goldlight bg-goldlight/20 mr-1" /> confirmed
        <span className="inline-block w-3 h-3 align-middle rounded-sm border border-dashed border-ivory/50 ml-3 mr-1" /> waiting
        <span className="inline-block w-3 h-3 align-middle rounded-full border border-goldlight/40 ml-3 mr-1" /> sibling
      </p>
      <ul className="text-left">
        {roots.map((n) => branch(n))}
        {/* anyone not reached above (e.g. a cousin with no link in the tree) */}
        {sortNodes(nodes.filter((n) => !placed.has(n.key))).map((n) => branch(n))}
      </ul>
      {mergeFrom && inSlot((() => {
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
      })())}
      {chosen && onAdd && !mergeFrom && inSlot(
        <div className="mt-3 rounded border border-goldlight bg-white/5 p-3">
          <div className="flex items-start justify-between gap-3">
            <p className="font-display text-lg text-cream leading-tight">{chosen.name}<span className="block font-sans text-xs text-ivory/70 mt-0.5">{[chosen.years, shortRel(chosen)].filter(Boolean).join(' · ')}</span></p>
            <button onClick={() => { setSel(null); reset(); }} aria-label="Close" className="shrink-0 w-8 h-8 rounded-full border border-ivory/40 text-lg leading-none">×</button>
          </div>
          {(() => {
            // Who is already in the tree for this person, so we only offer what is missing.
            const ps = [...(parents.get(chosen.key) || [])].map((k) => ({ n: byKey.get(k)!, r: parentRel.get(`${chosen.key}|${k}`) })).filter((x) => x.n);
            const father = ps.find((x) => x.r === 'father');
            const mother = ps.find((x) => x.r === 'mother');
            const other = ps.filter((x) => x !== father && x !== mother);
            const full = ps.length >= 2;
            // A parent's husband or wife already in the tree is very likely the other parent: offer them.
            const maybe = (rel: 'father' | 'mother') =>
              (rel === 'mother' ? !mother : !father) && !full
                ? ps.flatMap((x) => [...(spouses.get(x.n.key) || [])]).map((k) => byKey.get(k)!).filter((m, i, all) => m && m.confirmed && !ps.some((x) => x.n.key === m.key) && all.indexOf(m) === i)
                : [];
            const person = (n: Node) => people.find((x) => x.name === n.name && (x.years || '') === (n.years || ''));
            const line = (label: string, x?: { n: Node }) => x && (
              <p key={label + x.n.key} className="text-sm text-ivory"><span className="text-ivory/60">{label}:</span> <strong className="font-semibold">{x.n.confirmed ? '' : '? '}{x.n.name}</strong>{x.n.confirmed ? '' : ' (waiting)'}</p>
            );
            const mates = [...(spouses.get(chosen.key) || [])].map((k) => byKey.get(k)!).filter(Boolean);
            const kids = nodes.filter((c) => parents.get(c.key)?.has(chosen.key));
            const add = ADD.filter((a) => (a.rel === 'father' ? !father && !full : a.rel === 'mother' ? !mother && !full : true));
            return (
              <>
                {(ps.length > 0 || mates.length > 0 || kids.length > 0) && (
                  <div className="mt-3 space-y-0.5">
                    {line('Father', father)}
                    {line('Mother', mother)}
                    {other.map((x) => line('Parent', x))}
                    {mates.length > 0 && <p className="text-sm text-ivory"><span className="text-ivory/60">Married to:</span> {mates.map((m) => m.name).join(', ')}</p>}
                    {kids.length > 0 && <p className="text-sm text-ivory"><span className="text-ivory/60">Children:</span> {kids.map((m) => m.name.split(/\s+/)[0]).join(', ')}</p>}
                  </div>
                )}
                {onLink && (['mother', 'father'] as const).map((rel) => maybe(rel).length > 0 && (
                  <div key={rel} className="mt-3">
                    <p className="mb-1.5 text-sm text-ivory">Who is {chosen.name.split(/\s+/)[0]}’s {rel}?</p>
                    <div className="grid gap-1.5">
                      {maybe(rel).map((m) => (
                        <button key={m.key} disabled={busy} onClick={() => { const p = person(m); if (p) onLink(p, rel, chosen.name); setSel(null); }} className="px-3 py-2.5 rounded bg-wine text-cream text-sm font-semibold text-left disabled:opacity-50">
                          {m.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <p className="mt-3 mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ivory/60">Add a relative</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {add.map((a) => (
                    <button key={a.rel} onClick={() => pickRel(a.rel)} className="px-3 py-2.5 rounded bg-goldlight text-charcoal text-sm font-bold">
                      {a.label}
                    </button>
                  ))}
                </div>
              </>
            );
          })()}
          {chosen.side && <p className="mt-3 text-sm text-ivory/80">In your tree, but not on your direct line, so their own family hasn’t been searched.</p>}
          <p className="mt-4 mb-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ivory/60">This person</p>
          <div className="flex flex-wrap gap-1.5">
            {onEdit && (
              <button onClick={() => { const p = people.find((x) => x.name === chosen.name && (x.years || '') === (chosen.years || '')); if (p) onEdit(p); }} className="px-3 py-2 rounded-full text-sm border border-goldlight/60 text-goldlight font-semibold disabled:opacity-50">Fix a detail</button>
            )}
            {onAgain && (
              <button disabled={busy} onClick={() => { const p = people.find((x) => x.name === chosen.name && (x.years || '') === (chosen.years || '')); if (p) onAgain(p); }} className="px-3 py-2 rounded-full text-sm border border-goldlight/60 text-goldlight font-semibold disabled:opacity-50">{chosen.side ? 'Search this person’s family' : 'Search again for parents'}</button>
            )}
            {onMerge && nodes.filter((n) => n.confirmed).length > 1 && (
              <button onClick={() => { setMergeFrom(chosen.key); setMergeWith(null); }} className="px-3 py-2 rounded-full text-sm border border-goldlight/60 text-goldlight font-semibold disabled:opacity-50">Same person as…</button>
            )}
          </div>
        </div>
      ,
      )}
      {chosen && rel && onAdd && createPortal(
        // Opens at the top of the screen, above everything, so the phone keyboard never covers the fields.
        <div className="fixed inset-0 z-[200] bg-ink/80 overflow-y-auto" onClick={(e) => { if (e.target === e.currentTarget) reset(); }}>
          <div className="bg-cream text-ink p-4 pb-5 shadow-xl max-w-xl mx-auto sm:mt-10 sm:rounded-lg">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Add to the tree</p>
                <h3 className="font-display text-xl leading-tight">{chosen.name}’s {rel}</h3>
              </div>
              <button onClick={reset} aria-label="Close" className="shrink-0 w-9 h-9 rounded-full border border-line text-lg leading-none">×</button>
            </div>
            <div className="mt-3 space-y-2">
              <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} placeholder="Full name" aria-label="Full name" className="w-full rounded border border-line bg-white px-3 py-2.5 text-base" autoFocus />
              <div className="flex gap-2">
                <input value={born} onChange={(e) => setBorn(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="Born (year)" aria-label="Year born" inputMode="numeric" className="w-2/5 min-w-0 rounded border border-line bg-white px-3 py-2.5 text-base" />
                <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Town or state" aria-label="Where they lived" className="flex-1 min-w-0 rounded border border-line bg-white px-3 py-2.5 text-base" />
              </div>
              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Living or passed away">
                {[{ v: false, t: 'Has passed away' }, { v: true, t: 'Still living' }].map((o) => (
                  <button key={o.t} role="radio" aria-checked={alive === o.v} onClick={() => setAlive(o.v)} className={`px-3 py-2 rounded text-sm font-semibold border ${alive === o.v ? 'bg-ink text-cream border-ink' : 'bg-white border-line text-ink'}`}>
                    {o.t}
                  </button>
                ))}
              </div>
            </div>
            <button onClick={submit} disabled={!name.trim() || busy} className="mt-3 w-full px-4 py-3 rounded bg-wine text-cream font-bold disabled:opacity-40">
              {alive ? 'Add to my tree' : 'Search the records'}
            </button>
            <p className="mt-2 text-sm text-muted">
              {alive
                ? 'Living relatives stay private to your family. No search is run and none is used.'
                : `We look for records of ${him} and show the matches for you to confirm. Uses one search. The year and place help find the right person.`}
            </p>
            {!alive && onAddManual && (
              <button onClick={addAsIs} disabled={!name.trim() || busy} className="mt-3 w-full px-4 py-2.5 rounded border border-ink text-ink font-semibold disabled:opacity-40">
                Add without searching
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
