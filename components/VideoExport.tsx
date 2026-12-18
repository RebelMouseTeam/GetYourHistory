'use client';
import { useRef, useState } from 'react';
import { geoEquirectangular, geoInterpolate, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import land110 from 'world-atlas/land-110m.json';
import type { MapPlate, Scene } from '@/lib/types';

// Renders the storyboard into a real video file in the customer's browser
// (canvas + MediaRecorder): 1920×1080 or 1080×1920, ~5 s per scene, with the
// same Ken Burns pan/zoom and silent-readable captions as the on-page player.

const SCENE_S = 5.2;
const FPS = 30;
const landFeature: any = feature(land110 as any, (land110 as any).objects.land);

function pickMime() {
  const opts = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  return opts.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';
}

function loadImg(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((res) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawMap(ctx: CanvasRenderingContext2D, plate: MapPlate, W: number, H: number) {
  ctx.fillStyle = '#182635';
  ctx.fillRect(0, 0, W, H);
  const pts = plate.points.length ? plate.points : [{ lat: 20, lon: 0, label: '' }];
  const lons = pts.map((p) => p.lon).sort((a, b) => a - b);
  let gap = lons[0] + 360 - lons[lons.length - 1];
  let start = lons[0];
  for (let i = 1; i < lons.length; i++) if (lons[i] - lons[i - 1] > gap) { gap = lons[i] - lons[i - 1]; start = lons[i]; }
  const c = ((start + (360 - gap) / 2 + 540) % 360) - 180;
  const proj = geoEquirectangular().rotate([-c, 0]);
  proj.fitExtent([[W * 0.12, H * 0.12], [W * 0.88, H * 0.6]], { type: 'MultiPoint', coordinates: pts.map((p) => [p.lon, p.lat]) } as any);
  if (proj.scale() > H * 3) proj.scale(H * 3);
  const path = geoPath(proj, ctx);
  ctx.beginPath();
  path(landFeature);
  ctx.fillStyle = '#32485C';
  ctx.fill();
  ctx.strokeStyle = '#A67C37';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.setLineDash([14, 8]);
  ctx.strokeStyle = '#D4B06A';
  ctx.lineWidth = 5;
  for (const r of plate.routes) {
    const a = pts[r.from];
    const b = pts[r.to];
    if (!a || !b) continue;
    const it = geoInterpolate([a.lon, a.lat], [b.lon, b.lat]);
    ctx.beginPath();
    path({ type: 'LineString', coordinates: Array.from({ length: 33 }, (_, i) => it(i / 32)) } as any);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const p of pts) {
    const xy = proj([p.lon, p.lat]);
    if (!xy) continue;
    ctx.beginPath();
    ctx.arc(xy[0], xy[1], 10, 0, Math.PI * 2);
    ctx.fillStyle = p.color || '#8B2635';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }
}

function drawArt(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const g = ctx.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, Math.max(W, H) * 0.6);
  g.addColorStop(0, '#4A3728');
  g.addColorStop(1, '#141115');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const fw = Math.min(W, H) * 0.32;
  const fh = fw * 1.24;
  ctx.fillStyle = '#2B211B';
  ctx.strokeStyle = '#A67C37';
  ctx.lineWidth = 5;
  ctx.fillRect(W / 2 - fw / 2, H * 0.08, fw, fh);
  ctx.strokeRect(W / 2 - fw / 2, H * 0.08, fw, fh);
  ctx.fillStyle = '#8C6D53';
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.08 + fh * 0.35, fw * 0.2, 0, Math.PI * 2);
  ctx.fill();
}

async function renderVideo(
  scenes: Scene[],
  map: MapPlate,
  aspect: '16:9' | '9:16',
  onProgress: (p: number) => void,
): Promise<{ blob: Blob; ext: string }> {
  const W = aspect === '16:9' ? 1920 : 1080;
  const H = aspect === '16:9' ? 1080 : 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  await Promise.all([
    document.fonts.load('600 60px Cinzel'),
    document.fonts.load('700 60px Cinzel'),
    document.fonts.load('italic 400 40px "Cormorant Garamond"'),
    document.fonts.load('500 30px Inter'),
  ]);
  const imgs = await Promise.all(scenes.map((s) => (s.type === 'IMAGE' ? loadImg(s.imageUrl) : Promise.resolve(null))));
  const mime = pickMime();
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 8_000_000 });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  const S = W / 1920 > H / 1920 ? W / 1920 : H / 1920; // type scale
  const u = Math.min(W, H) / 1080;

  const draw = (si: number, t: number) => {
    const sc = scenes[si];
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (sc.type === 'INTRO_BLACK') {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = `600 ${Math.round(64 * u)}px Cinzel`;
      const lines = wrap(ctx, sc.headline || '', W * 0.8);
      const lh = 84 * u;
      const top = H / 2 - (lines.length * lh) / 2;
      ctx.fillStyle = '#A67C37';
      ctx.fillRect(W / 2 - 48 * u, top - 50 * u, 96 * u, 4 * u);
      ctx.fillStyle = '#fff';
      lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * lh + 56 * u));
      ctx.fillStyle = '#D4B06A';
      ctx.font = `italic 400 ${Math.round(40 * u)}px "Cormorant Garamond"`;
      ctx.fillText(sc.sub || '', W / 2, top + lines.length * lh + 50 * u);
      ctx.fillStyle = '#A67C37';
      ctx.fillRect(W / 2 - 48 * u, top + lines.length * lh + 90 * u, 96 * u, 4 * u);
      ctx.globalAlpha = 1;
    } else {
      // Ken Burns: scale 1 → 1.18, drift up-left
      const k = 1 + 0.18 * (1 - Math.pow(1 - t, 2));
      ctx.translate(W * 0.5, H * 0.4);
      ctx.scale(k, k);
      ctx.translate(-W * 0.5 - W * 0.02 * t, -H * 0.4 - H * 0.02 * t);
      const im = imgs[si];
      if (sc.type === 'MAP') drawMap(ctx, map, W, H);
      else if (im) {
        const r = Math.max(W / im.width, H / im.height);
        ctx.drawImage(im, (W - im.width * r) / 2, 0, im.width * r, im.height * r);
      } else drawArt(ctx, W, H);
      ctx.restore();
      ctx.save();
      const gh = H * 0.55;
      const g = ctx.createLinearGradient(0, H, 0, H - gh);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, H - gh, W, gh);
      const pad = 64 * u;
      const maxW = W - pad * 2;
      ctx.textAlign = 'left';
      ctx.font = `500 ${Math.round(30 * u)}px Inter`;
      const story = wrap(ctx, sc.story || '', maxW);
      ctx.font = `700 ${Math.round(48 * u)}px Cinzel`;
      const title = wrap(ctx, sc.title || '', maxW);
      let y = H - pad - 30 * u - story.length * 40 * u - title.length * 58 * u - 70 * u;
      ctx.font = `700 ${Math.round(24 * u)}px Cinzel`;
      const bw = ctx.measureText((sc.badge || '').toUpperCase()).width + 40 * u;
      ctx.fillStyle = '#A67C37';
      ctx.fillRect(pad, y, bw, 44 * u);
      ctx.fillStyle = '#141115';
      ctx.fillText((sc.badge || '').toUpperCase(), pad + 20 * u, y + 31 * u);
      y += 100 * u;
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${Math.round(48 * u)}px Cinzel`;
      title.forEach((l) => { ctx.fillText(l, pad, y); y += 58 * u; });
      ctx.font = `500 ${Math.round(30 * u)}px Inter`;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      y += 4 * u;
      story.forEach((l) => { ctx.fillText(l, pad, y); y += 40 * u; });
      if (sc.credit) {
        ctx.font = `italic 400 ${Math.round(22 * u)}px Inter`;
        ctx.fillStyle = 'rgba(212,176,106,0.85)';
        ctx.fillText(`Source: ${sc.credit}`, pad, y + 8 * u);
      }
    }
    // fade between scenes
    const edge = Math.min(t, 1 - t) * SCENE_S;
    if (edge < 0.35) {
      ctx.restore();
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${1 - edge / 0.35})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    void S;
  };

  rec.start(1000);
  const total = scenes.length * SCENE_S * 1000;
  const t0 = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const el = performance.now() - t0;
      if (el >= total) return resolve();
      const si = Math.min(scenes.length - 1, Math.floor(el / (SCENE_S * 1000)));
      draw(si, (el - si * SCENE_S * 1000) / (SCENE_S * 1000));
      onProgress(el / total);
      requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop();
  await done;
  const type = mime.split(';')[0] || 'video/webm';
  return { blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
}

export default function VideoExport({ scenes, map, fileBase }: { scenes: Scene[]; map: MapPlate; fileBase: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState('');
  const link = useRef<HTMLAnchorElement>(null);

  async function make(aspect: '16:9' | '9:16') {
    setErr('');
    if (typeof MediaRecorder === 'undefined') return setErr('This browser cannot record video. Please use Chrome, Edge or Safari on a computer.');
    setBusy(aspect);
    setPct(0);
    try {
      const { blob, ext } = await renderVideo(scenes, map, aspect, setPct);
      const a = link.current!;
      a.href = URL.createObjectURL(blob);
      a.download = `${fileBase}_${aspect === '16:9' ? '16x9' : '9x16'}.${ext}`;
      a.click();
    } catch (e: any) {
      setErr(e?.message || 'Video export failed.');
    } finally {
      setBusy(null);
    }
  }

  const btn = 'px-4 py-2.5 rounded font-display text-xs font-bold uppercase tracking-wider transition disabled:opacity-50';
  return (
    <div className="p-4 rounded bg-parchment border border-gold/50 space-y-2 no-print">
      <div className="text-xs font-display uppercase tracking-wider text-plum font-bold">Download Your Story Video</div>
      <p className="text-xs text-gray-600">
        Your video is rendered right here in your browser at full HD — about {Math.round(scenes.length * SCENE_S)} seconds per format. Keep this tab open while it records.
      </p>
      <div className="flex flex-wrap gap-2.5 items-center">
        <button disabled={!!busy} onClick={() => make('16:9')} className={`${btn} bg-plum text-goldlight border border-gold hover:bg-charcoal`}>
          ⬇ 16:9 Widescreen (TV / YouTube)
        </button>
        <button disabled={!!busy} onClick={() => make('9:16')} className={`${btn} border border-plum text-plum hover:bg-ivory`}>
          ⬇ 9:16 Vertical (Reels / WhatsApp)
        </button>
        {busy && (
          <span className="text-xs text-plum font-medium">
            Recording {busy}… {Math.round(pct * 100)}%
          </span>
        )}
      </div>
      {err && <p className="text-xs text-crimson">{err}</p>}
      {/* eslint-disable-next-line jsx-a11y/anchor-has-content */}
      <a ref={link} className="hidden" />
    </div>
  );
}
