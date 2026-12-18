'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { PublicProject } from '@/lib/gate';
import type { Sku } from '@/lib/types';
import { Rich } from './Chrome';
import { MapPlate } from './MapPlate';
import VideoPlayer from './VideoPlayer';
import { CheckoutModal, Pricing } from './Checkout';

export default function PreviewScreen({ initial, paymentsLive }: { initial: PublicProject; paymentsLive: boolean }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [sku, setSku] = useState<Sku | null>(null);

  // Poll while the background research job runs.
  useEffect(() => {
    if (p.status === 'ready' || p.status === 'error') return;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/projects/${p.id}`, { cache: 'no-store' });
      if (r.ok) setP(await r.json());
    }, 2000);
    return () => clearTimeout(t);
  }, [p]);

  // A project that never got confirmed goes back to step 2.
  useEffect(() => {
    if (p.status === 'created' || p.status === 'matching' || p.status === 'matched') router.replace(`/p/${p.id}/confirm`);
  }, [p.status, p.id, router]);

  const unlocked = p.entitlements.doc || p.entitlements.video;

  if (p.status === 'error') {
    return (
      <div className="bg-charcoal text-ivory p-6 sm:p-8 rounded-lg border border-gold shadow-xl space-y-3">
        <p className="font-display text-xs tracking-[0.22em] text-goldlight uppercase">Research Paused</p>
        <h3 className="font-display text-xl font-semibold">We hit a snag while climbing the archives.</h3>
        <p className="text-xs text-ivory/75">{p.error}</p>
        <button
          onClick={async () => {
            await fetch(`/api/projects/${p.id}/retry`, { method: 'POST' });
            const r = await fetch(`/api/projects/${p.id}`, { cache: 'no-store' });
            if (r.ok) setP(await r.json());
          }}
          className="text-xs px-3 py-1.5 rounded bg-gold text-charcoal font-semibold"
        >
          Try Again →
        </button>
      </div>
    );
  }

  if (p.status !== 'ready' || !p.story) {
    return (
      <div className="bg-charcoal text-ivory p-6 sm:p-8 rounded-lg border border-gold shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-display text-xs tracking-[0.22em] text-goldlight uppercase">Multi-Agent Archival Lookup Running</p>
            <h3 className="font-display text-xl font-semibold mt-1">Climbing Parish Registers, Senate Archives &amp; Museum Collections…</h3>
          </div>
          <span className="text-xs px-3 py-1 rounded bg-white/10 text-goldlight whitespace-nowrap">{p.progress}%</span>
        </div>
        <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
          <div className="bg-gold h-full transition-all duration-500" style={{ width: `${Math.max(8, p.progress)}%` }} />
        </div>
        <ul className="space-y-1.5 text-xs font-mono text-ivory/85">
          {(p.log.length ? p.log : [{ t: 0, msg: '• Opening parish, civil & museum archives…' }]).map((l, i) => (
            <li key={i}>{l.msg}</li>
          ))}
        </ul>
        <p className="text-[11px] text-ivory/50">Deep research usually takes 2–6 minutes. You can leave this page open — it updates by itself.</p>
      </div>
    );
  }

  const s = p.story;
  const ch1 = s.chapters[0];
  const locked = s.chapters.slice(1);

  return (
    <div className="space-y-8">
      {sku && <CheckoutModal projectId={p.id} sku={sku} paymentsLive={paymentsLive} onClose={() => setSku(null)} />}

      <div className="bg-charcoal text-ivory p-6 rounded-lg border border-gold shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-display tracking-[0.2em] text-goldlight uppercase">{s.spanBadge}</div>
          <h2 className="font-display text-2xl font-semibold mt-1">{s.familyTitle}</h2>
          <p className="font-serif italic text-base text-ivory/80 mt-0.5">{s.statsLine}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {unlocked ? (
            <Link href={`/p/${p.id}/library`} className="px-4 py-2.5 rounded bg-gold text-charcoal font-display text-xs font-bold tracking-wider uppercase hover:bg-goldlight transition">
              Open My Heirloom Library →
            </Link>
          ) : (
            <a href="#pricing" className="px-4 py-2.5 rounded bg-gold text-charcoal font-display text-xs font-bold tracking-wider uppercase hover:bg-goldlight transition">
              Unlock Full DOCX + Video ($59)
            </a>
          )}
        </div>
      </div>

      <VideoPlayer scenes={s.scenes} map={s.map} unlocked={p.entitlements.video} onUnlock={() => setSku('BUNDLE')} />

      <div className="bg-ivory double-frame rounded-lg p-6 sm:p-8 shadow-md space-y-6">
        <div className="text-center border-b border-gold/40 pb-5">
          <p className="font-display text-xs tracking-[0.24em] text-gold uppercase font-bold">Heirloom Chronicle Preview (Prologue &amp; Chapter I Unlocked)</p>
          <h3 className="font-display text-2xl sm:text-3xl font-bold text-charcoal mt-1">{s.familyTitle}</h3>
          <p className="font-serif italic text-lg text-gray-700 mt-1">{s.subtitle}</p>
        </div>

        <div className="space-y-4 font-serif text-lg leading-relaxed text-gray-900 prose-gyh">
          <p><Rich text={s.prologue} /></p>
          {ch1 && (
            <>
              <h4 className="font-display text-lg font-bold text-plum pt-3">{ch1.heading}</h4>
              {ch1.paragraphs.map((t, i) => (
                <p key={i}><Rich text={t} /></p>
              ))}
            </>
          )}
        </div>

        {s.map.points.length > 0 && <MapPlate plate={s.map} />}

        {locked.length > 0 && !p.entitlements.doc && (
          <div className="space-y-3 pt-4 border-t border-gold/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm uppercase tracking-wider text-plum font-bold">Locked Chapters Ready to Compile in Your Full Download:</h4>
              <span className="text-xs text-crimson font-semibold">🔒 Purchase below to unlock Chapters II–{toRoman(s.chapters.length)} + Appendices</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {locked.map((c) => (
                <div key={c.heading} className="p-3.5 rounded bg-parchment border border-gold/40">
                  <div className="font-bold text-plum">🔒 {c.lockedTitle}</div>
                  <p className="text-gray-600 mt-1">{c.teaser}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <Pricing onSelect={setSku} />
    </div>
  );
}

export function toRoman(n: number) {
  return ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] || String(n);
}
