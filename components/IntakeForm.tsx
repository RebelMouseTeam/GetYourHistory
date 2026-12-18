'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PrimaryButton } from './Chrome';

const ERA_OPTIONS = [
  { id: 'any', label: 'Not sure / Any era', sub: 'Search all records (1700–1975)' },
  { id: '1940s', label: '1940s – 1960s', sub: 'Parents / Post-War & Baby Boom' },
  { id: '1920s', label: '1920s – 1930s', sub: 'Grandparents / Interwar & WWII' },
  { id: '1900s', label: '1900s – 1910s', sub: 'Great-Grandparents / Early 1900s' },
  { id: '1880s', label: '1880s – 1890s', sub: 'Late 1800s / Victorian & Porfirian' },
  { id: 'pre1880', label: 'Before 1880', sub: '18th–19th Century Roots' },
];
const DECADES = ['1850s', '1860s', '1870s', '1880s', '1890s', '1900s', '1910s', '1920s', '1930s', '1940s', '1950s', '1960s', '1970s'];

const PRESETS = {
  rocha: {
    name1: 'Evangelina Woodhouse Ainsa',
    place1: 'Mexico City & Sonora, Mexico',
    name2: 'Dr. Frank Dudley Berry',
    place2: 'Milford, MA & Los Altos, CA',
    era2: '1910s (b. 1919)',
    era: '1920s',
    branch2: true,
  },
  irish: {
    name1: 'Patrick Joseph Sullivan',
    place1: 'County Cork, Ireland & Boston, MA',
    name2: "Brigid Mary O'Connor",
    place2: 'Charlestown, Boston, MA',
    era2: 'Not sure / Any era',
    era: '1880s',
    branch2: true,
  },
  custom: { name1: '', place1: '', name2: '', place2: '', era2: '', era: 'any', branch2: true },
};

const inputCls =
  'w-full px-3.5 py-2.5 rounded border border-gold/50 bg-white text-charcoal font-medium focus:outline-none focus:border-plum';
const smallInputCls = 'w-full px-3 py-2 text-sm rounded border border-gold/40 bg-white focus:outline-none focus:border-plum';

export default function IntakeForm() {
  const router = useRouter();
  const [f, setF] = useState(PRESETS.rocha);
  const [decade, setDecade] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));
  const load = (k: keyof typeof PRESETS) => {
    setF(PRESETS[k]);
    setDecade('');
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name1.trim() || !f.place1.trim()) {
      setErr('Please enter at least one ancestor name and a place they lived.');
      return;
    }
    setBusy(true);
    setErr('');
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        primary: { name: f.name1, place: f.place1, era: decade || f.era },
        second: f.branch2 && f.name2.trim() ? { name: f.name2, place: f.place2, era: f.era2 } : null,
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      setErr(j.error || 'Something went wrong. Please try again.');
      return;
    }
    router.push(`/p/${j.id}/confirm`);
  }

  return (
    <section className="space-y-6">
      <div className="bg-charcoal text-ivory p-6 sm:p-8 rounded-lg border border-gold/60 text-center shadow-xl">
        <p className="font-display text-xs tracking-[0.25em] text-goldlight uppercase mb-2">Step 1 of 4 • Start With What You Know</p>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-wide mb-2">Uncover Your Family&apos;s True Historical Chronicle</h1>
        <p className="font-serif italic text-lg text-ivory/85 max-w-2xl mx-auto">
          Enter just one parent, grandparent, or great-grandparent name and a place they lived. We trace up to 10 generations, authentic museum
          portraits, and the famous historical leaders in their circle.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="text-goldlight/80 mr-1">Try a 1-click sample family:</span>
          <button type="button" onClick={() => load('rocha')} className="px-3 py-1.5 rounded bg-gold text-charcoal font-semibold hover:bg-goldlight transition">
            Rocha, Woodhouse, Ainza &amp; Berry (10 Gens)
          </button>
          <button type="button" onClick={() => load('irish')} className="px-3 py-1.5 rounded bg-white/10 border border-gold/40 text-ivory hover:bg-white/20 transition">
            Sullivan &amp; O&apos;Connor (Cork → Boston)
          </button>
          <button type="button" onClick={() => load('custom')} className="px-3 py-1.5 rounded bg-white/5 border border-white/20 text-ivory/80 hover:bg-white/15 transition">
            Clear &amp; Enter My Own Family
          </button>
        </div>
      </div>

      <form onSubmit={submit} className="bg-ivory double-frame rounded-lg p-6 sm:p-8 shadow-md space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label htmlFor="n1" className="block text-xs font-display tracking-wider uppercase text-plum font-bold mb-1.5">
              1. Parent, Grandparent, or Ancestor Name <span className="text-crimson">*</span>
            </label>
            <input id="n1" value={f.name1} onChange={(e) => set('name1', e.target.value)} placeholder="e.g., Evangelina Woodhouse Ainsa" className={inputCls} />
            <p className="text-xs text-gray-500 mt-1">Maiden names or dual Hispanic surnames work great.</p>
          </div>
          <div>
            <label htmlFor="p1" className="block text-xs font-display tracking-wider uppercase text-plum font-bold mb-1.5">
              2. City, State, or Country They Lived In <span className="text-crimson">*</span>
            </label>
            <input id="p1" value={f.place1} onChange={(e) => set('place1', e.target.value)} placeholder="e.g., Mexico City, Mexico or Milford, MA" className={inputCls} />
            <p className="text-xs text-gray-500 mt-1">Birthplace, marriage town, or where they raised family.</p>
          </div>
        </div>

        <div className="pt-2 border-t border-gold/25">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-xs font-display tracking-wider uppercase text-plum font-bold">3. Decade or Era They Were Born In</span>
            <span className="px-2.5 py-0.5 rounded-full bg-gold/15 text-gold font-semibold text-xs border border-gold/30">Optional — skip if you&apos;re not sure</span>
          </div>
          <p className="text-xs text-gray-600 mb-3">
            Don&apos;t know when they were born? Leave <strong>&quot;Not sure / Any era&quot;</strong> selected and we will search across all historical records (1700–1975) automatically.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {ERA_OPTIONS.map((o) => {
              const active = f.era === o.id && !decade;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    set('era', o.id);
                    setDecade('');
                  }}
                  className={`text-left p-3 rounded border transition ${active ? 'bg-plum text-ivory border-gold shadow-sm' : 'bg-white text-charcoal border-gold/35 hover:bg-parchment'}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs">{o.label}</span>
                    {active && <span className="text-goldlight text-xs">✓</span>}
                  </div>
                  <div className={`text-[11px] mt-0.5 ${active ? 'text-ivory/80' : 'text-gray-500'}`}>{o.sub}</div>
                </button>
              );
            })}
          </div>
          <div className="mt-3">
            <button type="button" onClick={() => setDrawer(!drawer)} className="text-xs font-medium text-plum underline hover:text-gold">
              Know their exact birth decade or year? Pick a specific decade (1850s–1970s) ▾
            </button>
            {drawer && (
              <div className="mt-2.5 p-3 rounded bg-parchment border border-gold/30 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {DECADES.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDecade(decade === d ? '' : d)}
                      className={`px-2.5 py-1 rounded text-xs font-medium border ${decade === d ? 'bg-plum text-goldlight border-gold' : 'bg-white text-charcoal border-gold/40 hover:bg-ivory'}`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-xs text-gray-600">Or enter approximate birth year:</span>
                  <input
                    inputMode="numeric"
                    placeholder="e.g. 1929"
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, '').slice(0, 4);
                      e.target.value = v;
                      if (v.length === 4) setDecade(`b. ~${v}`);
                    }}
                    className="w-28 px-2.5 py-1 text-xs rounded border border-gold/50 bg-white"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-gold/25">
          <button type="button" onClick={() => set('branch2', !f.branch2)} className="text-xs font-semibold text-plum flex items-center gap-1.5 hover:text-gold">
            <span>{f.branch2 ? '−' : '+'}</span> Unite a Second Family Line or Spouse Branch (Optional)
          </button>
          {f.branch2 && (
            <div className="mt-3 p-4 rounded bg-parchment/70 border border-gold/30 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="n2" className="block text-xs font-semibold text-plum mb-1">Second Branch Ancestor Name</label>
                <input id="n2" value={f.name2} onChange={(e) => set('name2', e.target.value)} placeholder="e.g., Frank Dudley Berry" className={smallInputCls} />
              </div>
              <div>
                <label htmlFor="p2" className="block text-xs font-semibold text-plum mb-1">Place They Lived</label>
                <input id="p2" value={f.place2} onChange={(e) => set('place2', e.target.value)} placeholder="e.g., Milford, MA" className={smallInputCls} />
              </div>
              <div>
                <label htmlFor="e2" className="block text-xs font-semibold text-plum mb-1">Birth Decade / Era (Optional)</label>
                <input id="e2" value={f.era2} onChange={(e) => set('era2', e.target.value)} placeholder="Not sure / Any era" className={smallInputCls} />
              </div>
            </div>
          )}
        </div>

        {err && <p className="text-sm text-crimson font-medium">{err}</p>}

        <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-gray-600 flex items-center gap-2">
            <span className="text-gold font-bold">✓</span> Zero AI &quot;fake grandparents&quot; — 100% verified archival portraits &amp; maps
          </div>
          <PrimaryButton type="submit" disabled={busy}>
            {busy ? 'Opening the Archives…' : 'Search Historical Archives →'}
          </PrimaryButton>
        </div>
      </form>
    </section>
  );
}
