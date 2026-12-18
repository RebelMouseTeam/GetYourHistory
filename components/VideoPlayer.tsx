'use client';
import { useEffect, useState } from 'react';
import type { MapPlate, Scene } from '@/lib/types';
import { MapSvg } from './MapPlate';

export const SCENE_MS = 5200;

export function ArtSvg({ kind }: { kind?: string }) {
  if (kind === 'METEORITE')
    return (
      <svg viewBox="0 0 600 340" preserveAspectRatio="xMidYMid slice" className="w-full h-full kb-active">
        <rect width="600" height="340" fill="#1B1F24" />
        <ellipse cx="300" cy="145" rx="95" ry="74" fill="#4A4843" stroke="#A67C37" strokeWidth="3" />
        <ellipse cx="305" cy="145" rx="44" ry="34" fill="#1B1F24" stroke="#2D2C29" strokeWidth="3" />
        <rect x="245" y="220" width="110" height="45" rx="4" fill="#64748B" />
      </svg>
    );
  return (
    <svg viewBox="0 0 600 340" preserveAspectRatio="xMidYMid slice" className="w-full h-full kb-active">
      <defs>
        <radialGradient id="g1" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#4A3728" />
          <stop offset="100%" stopColor="#141115" />
        </radialGradient>
      </defs>
      <rect width="600" height="340" fill="url(#g1)" />
      <rect x="215" y="28" width="170" height="210" rx="6" fill="#2B211B" stroke="#A67C37" strokeWidth="2.5" />
      <circle cx="300" cy="102" r="34" fill="#8C6D53" />
      <path d="M242,215 Q300,150 358,215 Z" fill="#3D2E24" stroke="#D4B06A" strokeWidth="1.2" />
    </svg>
  );
}

function SceneImage({ sc }: { sc: Scene }) {
  const [failed, setFailed] = useState(false);
  if (!sc.imageUrl || failed) return <ArtSvg kind={sc.art} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={sc.imageUrl} alt={sc.title || ''} onError={() => setFailed(true)} className="w-full h-full object-cover object-top kb-active" />;
}

export function SceneView({
  sc,
  idx,
  total,
  locked,
  map,
  onUnlock,
}: {
  sc: Scene;
  idx: number;
  total: number;
  locked: boolean;
  map: MapPlate;
  onUnlock?: () => void;
}) {
  if (locked) {
    return (
      <div className="w-full h-full bg-charcoal flex flex-col items-center justify-center text-center p-6 space-y-3">
        <span className="px-3 py-1 rounded-full bg-gold/20 text-goldlight text-xs font-display uppercase tracking-wider border border-gold/40">
          Preview Limit Reached (Scene {idx + 1} of {total})
        </span>
        <h4 className="font-display text-lg sm:text-xl text-ivory font-bold max-w-md">{sc.title}</h4>
        <p className="text-xs text-ivory/75 max-w-md">
          Unlock the Complete Heirloom Bundle below to watch and download all {total} archival pan-and-zoom scenes in 16:9 and 9:16.
        </p>
        <button onClick={onUnlock} className="px-4 py-2 rounded bg-goldlight text-charcoal font-display text-xs font-bold uppercase tracking-wider">
          Unlock Full Story Video →
        </button>
      </div>
    );
  }
  if (sc.type === 'INTRO_BLACK') {
    return (
      <div className="w-full h-full bg-black flex flex-col items-center justify-center text-center px-6 sm:px-12">
        <div className="w-12 h-0.5 bg-gold mb-4" />
        <h3 className="font-display text-white text-lg sm:text-2xl md:text-3xl font-semibold tracking-wide leading-snug">{sc.headline}</h3>
        <p className="font-serif italic text-goldlight text-sm sm:text-base mt-3">{sc.sub}</p>
        <div className="w-12 h-0.5 bg-gold mt-4" />
      </div>
    );
  }
  return (
    <div className="w-full h-full relative overflow-hidden" style={{ background: sc.bg || '#141115' }}>
      {sc.type === 'MAP' ? <MapSvg plate={map} dark className="w-full h-full kb-active" /> : <SceneImage sc={sc} />}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent p-4 sm:p-6 text-left space-y-1.5">
        <span className="inline-block px-2.5 py-0.5 rounded bg-gold text-charcoal font-display text-[10px] sm:text-xs font-bold tracking-wider uppercase">{sc.badge}</span>
        <h4 className="font-display text-white text-sm sm:text-lg font-bold leading-tight">{sc.title}</h4>
        <p className="text-white/95 text-xs sm:text-sm font-medium leading-snug max-w-2xl">{sc.story}</p>
        {sc.credit && <div className="text-[10px] text-goldlight/80 italic pt-0.5">Source: {sc.credit}</div>}
      </div>
    </div>
  );
}

export default function VideoPlayer({
  scenes,
  map,
  unlocked,
  freeScenes = 4,
  onUnlock,
  headerLeft,
}: {
  scenes: Scene[];
  map: MapPlate;
  unlocked: boolean;
  freeScenes?: number;
  onUnlock?: () => void;
  headerLeft?: React.ReactNode;
}) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [aspect, setAspect] = useState<'16:9' | '9:16'>('16:9');
  const total = scenes.length;

  useEffect(() => {
    if (!playing) return;
    const limit = unlocked ? total : Math.min(total, freeScenes + 1);
    const t = setTimeout(() => setI((x) => (x + 1) % limit), SCENE_MS);
    return () => clearTimeout(t);
  }, [i, playing, unlocked, total, freeScenes]);

  const sc = scenes[i];
  const locked = !unlocked && i >= freeScenes;
  const on = 'px-2.5 py-1 rounded bg-plum text-ivory font-semibold';
  const off = 'px-2.5 py-1 rounded border border-gold/50 text-plum';

  return (
    <div className="bg-ivory double-frame rounded-lg p-5 sm:p-6 shadow-md space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/30 pb-3">
        <div>
          {headerLeft ?? (
            <>
              <span className="text-xs font-display uppercase tracking-wider text-gold font-bold">1-Minute Style Preview • Readable Without Audio</span>
              <h3 className="font-display text-lg font-semibold text-charcoal">Archival Pan-and-Zoom Story Video Preview</h3>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button onClick={() => setAspect('16:9')} className={aspect === '16:9' ? on : off}>16:9 Widescreen</button>
          <button onClick={() => setAspect('9:16')} className={aspect === '9:16' ? on : off}>9:16 Vertical</button>
        </div>
      </div>

      <div className="flex justify-center bg-charcoal/95 p-3 sm:p-5 rounded-lg">
        <div
          className={`relative overflow-hidden bg-black border border-gold/50 shadow-2xl w-full ${aspect === '16:9' ? 'max-w-3xl' : 'max-w-xs'}`}
          style={{ aspectRatio: aspect === '16:9' ? '16/9' : '9/16' }}
        >
          <div key={`${i}-${aspect}`} className="w-full h-full relative flex items-center justify-center">
            {sc && <SceneView sc={sc} idx={i} total={total} locked={locked} map={map} onUnlock={onUnlock} />}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          <button onClick={() => setI((x) => (x - 1 + total) % total)} className="px-3 py-1.5 rounded border border-gold/50 text-xs font-semibold text-plum hover:bg-parchment">◀ Prev</button>
          <button onClick={() => setPlaying(!playing)} className="px-4 py-1.5 rounded bg-plum text-ivory text-xs font-semibold hover:bg-charcoal">
            {playing ? '❚❚ Pause' : '▶ Play'}
          </button>
          <button onClick={() => setI((x) => (x + 1) % total)} className="px-3 py-1.5 rounded border border-gold/50 text-xs font-semibold text-plum hover:bg-parchment">Next ▶</button>
          <span className="text-xs text-gray-600 ml-2">
            Scene {i + 1} of {total} {unlocked ? '(All Scenes Unlocked)' : `(Free Preview: Scenes 1–${freeScenes})`}
          </span>
        </div>
        <div className="text-xs text-gray-500 italic">Opens on solid black + white title lettering • Zero fake AI grandparents</div>
      </div>
    </div>
  );
}
