'use client';
import { useState } from 'react';
import Link from 'next/link';
import type { PublicProject } from '@/lib/gate';
import type { Sku } from '@/lib/types';
import { Rich } from './Chrome';
import { MapPlate } from './MapPlate';
import VideoPlayer from './VideoPlayer';
import VideoExport from './VideoExport';
import { CheckoutModal } from './Checkout';

const CARD: Record<string, { box: string; label: string; name: string; note: string }> = {
  teal: { box: 'bg-white border-teal', label: 'text-teal', name: 'text-charcoal', note: 'text-gray-600' },
  crimson: { box: 'bg-white border-crimson', label: 'text-crimson', name: 'text-charcoal', note: 'text-gray-600' },
  gold: { box: 'bg-white border-gold', label: 'text-gold', name: 'text-charcoal', note: 'text-gray-600' },
  plum: { box: 'bg-white border-plum', label: 'text-plum', name: 'text-charcoal', note: 'text-gray-600' },
  featured: { box: 'bg-plum text-ivory border-gold', label: 'text-goldlight', name: '', note: 'text-ivory/80' },
};

export default function LibraryScreen({ p, paymentsLive }: { p: PublicProject; paymentsLive: boolean }) {
  const s = p.story!;
  const ent = p.entitlements;
  const [sku, setSku] = useState<Sku | null>(null);
  const fileBase = s.familyTitle.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'Family';
  const btnGold = 'px-4 py-2.5 rounded bg-goldlight text-charcoal font-display text-xs font-bold uppercase tracking-wider hover:bg-white transition';
  const btnOutline = 'px-4 py-2.5 rounded border border-goldlight text-goldlight font-display text-xs font-bold uppercase tracking-wider hover:bg-white/10 transition';

  return (
    <section className="space-y-6">
      {sku && <CheckoutModal projectId={p.id} sku={sku} paymentsLive={paymentsLive} onClose={() => setSku(null)} />}

      <div className="bg-charcoal text-ivory p-6 sm:p-8 rounded-lg border border-gold shadow-xl flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <span className="px-2.5 py-0.5 rounded bg-teal text-white text-xs font-bold uppercase tracking-wider">✓ Unlocked &amp; Compiled</span>
          <h2 className="font-display text-2xl font-semibold mt-2">{s.familyTitle} — Unlocked Heirloom Library</h2>
          <p className="text-xs text-ivory/80 mt-1">
            {ent.doc && ent.video
              ? `All ${s.chapters.length} narrative chapters, all ${s.scenes.length} silent-readable video scenes, the pedigree chart, and downloadable files are ready.`
              : ent.doc
                ? `All ${s.chapters.length} narrative chapters, the pedigree chart and your Word / PDF chronicle are ready.`
                : `All ${s.scenes.length} silent-readable video scenes are ready to watch and download.`}{' '}
            Bookmark this page — it is your permanent family library.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {ent.doc && (
            <>
              <a href={`/api/projects/${p.id}/docx`} className={btnGold}>⬇ Download Word Chronicle (.DOCX)</a>
              <button onClick={() => window.print()} className={btnOutline}>⎙ Print / Save as PDF</button>
            </>
          )}
          {ent.video && (
            <a href={`/api/projects/${p.id}/storyboard`} className={btnOutline}>⬇ Download Video Storyboard (.JSON)</a>
          )}
          {!ent.video && (
            <button onClick={() => setSku('VIDEO')} className="px-3.5 py-2.5 rounded bg-white/10 text-ivory text-xs font-semibold hover:bg-white/20">
              ＋ Add the Story Video — $29
            </button>
          )}
          {!ent.doc && (
            <button onClick={() => setSku('DOC')} className="px-3.5 py-2.5 rounded bg-white/10 text-ivory text-xs font-semibold hover:bg-white/20">
              ＋ Add the Illustrated Chronicle — $39
            </button>
          )}
        </div>
      </div>

      {ent.video && (
        <div className="space-y-3 no-print">
          <VideoPlayer
            scenes={s.scenes}
            map={s.map}
            unlocked
            headerLeft={
              <>
                <span className="text-xs font-display uppercase tracking-wider text-gold font-bold">Full Story Video • Readable Without Audio</span>
                <h3 className="font-display text-lg font-semibold text-charcoal">All {s.scenes.length} Archival Pan-and-Zoom Scenes</h3>
              </>
            }
          />
          <VideoExport scenes={s.scenes} map={s.map} fileBase={fileBase} />
        </div>
      )}

      <div className="bg-ivory double-frame rounded-lg p-6 sm:p-10 shadow-md space-y-8">
        <div className="text-center border-b border-gold/40 pb-5">
          <p className="font-display text-xs tracking-[0.24em] text-gold uppercase font-bold">Heirloom Family Chronicle</p>
          <h3 className="font-display text-2xl sm:text-3xl font-bold text-charcoal mt-1">{s.familyTitle}</h3>
          <p className="font-serif italic text-lg text-gray-700 mt-1">{s.subtitle}</p>
        </div>

        <div className="space-y-8 font-serif text-lg leading-relaxed text-gray-900 prose-gyh">
          <p><Rich text={s.prologue} /></p>
          {s.chapters.map((c, i) =>
            c.paragraphs.length ? (
              <div key={i} className="space-y-4">
                <h4 className={`font-display text-lg font-bold text-plum ${i === 0 ? 'pt-3' : 'pt-4 border-t border-gold/30'}`}>{c.heading}</h4>
                {c.paragraphs.map((t, j) => (
                  <p key={j}><Rich text={t} /></p>
                ))}
                {i === 0 && s.map.points.length > 0 && (
                  <div className="font-sans text-base">
                    <MapPlate plate={s.map} />
                  </div>
                )}
              </div>
            ) : null,
          )}
        </div>

        {!ent.doc && (
          <div className="p-4 rounded bg-parchment border border-gold/40 text-sm text-plum flex flex-wrap items-center justify-between gap-3 no-print">
            <span>🔒 Chapters II–{s.chapters.length} and the pedigree chart are part of the Illustrated Chronicle.</span>
            <button onClick={() => setSku('DOC')} className="px-4 py-2 rounded bg-plum text-goldlight border border-gold font-display text-xs uppercase tracking-wider font-bold">
              Add the Chronicle — $39
            </button>
          </div>
        )}

        {ent.doc && s.pedigree.length > 0 && (
          <div className="pt-6 border-t border-gold/40 space-y-3">
            <h3 className="font-display text-base uppercase tracking-wider text-plum font-bold text-center">{s.pedigreeTitle}</h3>
            <div className="p-4 rounded bg-parchment border border-gold/50 overflow-x-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-sans">
                {s.pedigree.map((g, i) => {
                  const c = CARD[g.color] || CARD.teal;
                  return (
                    <div key={i} className={`p-3 rounded border ${c.box}`}>
                      <div className={`font-bold uppercase text-[10px] ${c.label}`}>{g.gens}</div>
                      <div className={`font-bold mt-0.5 ${c.name}`}>{g.names}</div>
                      <div className={`mt-0.5 ${c.note}`}>{g.note}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {ent.doc && s.sources.length > 0 && (
          <div className="pt-6 border-t border-gold/40 space-y-2">
            <h3 className="font-display text-base uppercase tracking-wider text-plum font-bold text-center">Appendix B — Sources</h3>
            <ul className="text-xs text-gray-700 space-y-1 columns-1 sm:columns-2">
              {s.sources.map((src) => (
                <li key={src.url} className="break-inside-avoid">
                  <a href={src.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-plum">{src.title || src.url}</a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="text-center no-print">
        <Link href={`/p/${p.id}`} className="text-xs underline text-plum">← Back to the story preview</Link>
      </div>
    </section>
  );
}
