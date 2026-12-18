'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Matches } from '@/lib/types';
import { PrimaryButton } from './Chrome';

export default function ConfirmScreen({ id, initial, names }: { id: string; initial: Matches | null; names: string }) {
  const router = useRouter();
  const [m, setM] = useState<Matches | null>(initial);
  const [err, setErr] = useState('');
  const [sel, setSel] = useState<string[]>(initial ? initial.candidates.filter((c) => c.checked).map((c) => c.id) : []);
  const [busy, setBusy] = useState(false);

  async function load() {
    setErr('');
    const r = await fetch(`/api/projects/${id}/matches`, { method: 'POST' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(j.error || 'We could not reach the archives. Please try again.');
    setM(j.matches);
    setSel(j.matches.candidates.filter((c: any) => c.checked).map((c: any) => c.id));
  }
  useEffect(() => {
    if (!m) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function confirm() {
    setBusy(true);
    const r = await fetch(`/api/projects/${id}/research`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selected: sel }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      setBusy(false);
      return setErr(j.error || 'Could not start research.');
    }
    router.push(`/p/${id}`);
  }

  if (!m) {
    return (
      <div className="bg-charcoal text-ivory p-6 sm:p-8 rounded-lg border border-gold shadow-xl space-y-4">
        <p className="font-display text-xs tracking-[0.22em] text-goldlight uppercase">Step 2 of 4 • Identity Disambiguation</p>
        <h2 className="font-display text-xl font-semibold">Cross-Referencing Parish Registers, Vital Indexes &amp; Surname Variants…</h2>
        <p className="text-xs text-ivory/75">Resolving spellings, maiden names and homonyms for <strong>{names}</strong>. This usually takes 20–60 seconds.</p>
        {err ? (
          <div className="flex items-center gap-3">
            <span className="text-xs text-goldlight">{err}</span>
            <button onClick={load} className="text-xs px-3 py-1 rounded bg-white/10 hover:bg-white/20 text-goldlight">Try again</button>
          </div>
        ) : (
          <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
            <div className="bg-gold h-full w-1/3 animate-pulse" />
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="bg-ivory double-frame rounded-lg p-6 sm:p-8 shadow-md space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gold/30 pb-4">
        <div>
          <p className="font-display text-xs tracking-[0.2em] uppercase text-gold font-bold">Step 2 of 4 • Identity Disambiguation</p>
          <h2 className="font-display text-2xl font-semibold text-charcoal mt-1">Confirm Your Family Matches Before Deep Research</h2>
          <p className="text-xs text-teal font-medium mt-1">{m.eraNotice}</p>
        </div>
        <Link href="/" className="text-xs px-3 py-1.5 rounded border border-gold/50 text-plum hover:bg-parchment">
          ← Edit Search Inputs
        </Link>
      </div>

      <div className="p-3.5 rounded bg-parchment border border-gold/35">
        <div className="text-xs font-bold text-plum uppercase tracking-wider mb-2">Automatic Archival Spelling &amp; Maiden-Name Resolution Applied:</div>
        <div className="flex flex-wrap gap-2 text-xs">
          {m.variants.map((v) => (
            <span key={v} className="px-2.5 py-1 rounded bg-white border border-gold/40 text-charcoal font-medium">✦ {v}</span>
          ))}
        </div>
      </div>

      <div className="space-y-3.5">
        {m.candidates.map((c) => {
          const on = sel.includes(c.id);
          return (
            <label
              key={c.id}
              className={`flex items-start gap-3.5 p-4 rounded-lg border cursor-pointer transition ${on ? 'bg-white border-gold shadow-sm' : 'bg-gray-50/80 border-gray-300 opacity-75'}`}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => setSel((s) => (on ? s.filter((x) => x !== c.id) : [...s, c.id]))}
                className="mt-1 w-4 h-4 accent-[#2B1E38]"
              />
              <div className="flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm text-charcoal">{c.title}</span>
                  <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${on ? 'bg-teal/15 text-teal border border-teal/30' : 'bg-gray-200 text-gray-600'}`}>{c.conf}</span>
                </div>
                <div className="text-xs text-plum font-medium mt-0.5">{c.loc}</div>
                <div className="text-xs text-gray-600 mt-1">{c.preview}</div>
              </div>
            </label>
          );
        })}
      </div>

      {err && <p className="text-sm text-crimson">{err}</p>}

      <div className="pt-3 border-t border-gold/30 flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs text-gray-600">Select one or more verified branches above to climb up to 10 generations.</p>
        <PrimaryButton onClick={confirm} disabled={busy || sel.length === 0}>
          {busy ? 'Starting Research…' : 'Confirm & Build Family Story →'}
        </PrimaryButton>
      </div>
    </section>
  );
}
