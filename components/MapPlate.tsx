'use client';
import { useMemo } from 'react';
import { geoEquirectangular, geoPath, geoInterpolate } from 'd3-geo';
import { feature } from 'topojson-client';
import land110 from 'world-atlas/land-110m.json';
import type { MapPlate as Plate } from '@/lib/types';

// Real Natural Earth coastlines, styled like the Figma "Cartographic Plate".

const W = 760;
const H = 240;
const landFeature: any = feature(land110 as any, (land110 as any).objects.land);

/** Centre longitude of the smallest arc that contains every point (handles Pacific routes). */
function centreLon(lons: number[]) {
  if (lons.length < 2) return lons[0] || 0;
  const s = [...lons].sort((a, b) => a - b);
  let gap = s[0] + 360 - s[s.length - 1];
  let start = s[0];
  for (let i = 1; i < s.length; i++) {
    const g = s[i] - s[i - 1];
    if (g > gap) {
      gap = g;
      start = s[i];
    }
  }
  const span = 360 - gap;
  return ((start + span / 2 + 540) % 360) - 180;
}

export function MapSvg({ plate, dark = false, className = '' }: { plate: Plate; dark?: boolean; className?: string }) {
  const { landPath, routes, pins } = useMemo(() => {
    const pts = plate.points.length ? plate.points : [{ label: '', lat: 20, lon: 0 }];
    const c = centreLon(pts.map((p) => p.lon));
    const proj = geoEquirectangular().rotate([-c, 0]);
    const mp = { type: 'MultiPoint', coordinates: pts.map((p) => [p.lon, p.lat]) } as any;
    proj.fitExtent([[70, 40], [W - 70, H - 30]], mp);
    // Don't zoom in absurdly far when all points are close together.
    if (proj.scale() > 900) proj.scale(900);
    const path = geoPath(proj);
    const routes = plate.routes
      .filter((r) => pts[r.from] && pts[r.to])
      .map((r) => {
        const a = pts[r.from];
        const b = pts[r.to];
        const interp = geoInterpolate([a.lon, a.lat], [b.lon, b.lat]);
        const line = { type: 'LineString', coordinates: Array.from({ length: 33 }, (_, i) => interp(i / 32)) } as any;
        return { d: path(line) || '', color: r.color || '#2B1E38', dashed: !!r.dashed };
      });
    const pins = pts.map((p) => {
      const xy = proj([p.lon, p.lat]) || [0, 0];
      return { ...p, x: xy[0], y: xy[1], below: false };
    });
    // Put a label under its pin when another pin sits close by, so labels never collide.
    // For pins that sit close together, the higher pin labels above and the lower one below.
    pins.forEach((a, i) =>
      pins.forEach((b, j) => {
        if (j <= i || Math.abs(b.x - a.x) > 160 || Math.abs(b.y - a.y) > 40) return;
        if (a.y <= b.y) b.below = true;
        else a.below = true;
      }),
    );
    return { landPath: path(landFeature) || '', routes, pins };
  }, [plate]);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={plate.title}>
      <rect width={W} height={H} fill={dark ? '#182635' : '#E2ECF3'} />
      <path d={landPath} fill={dark ? '#32485C' : '#E7D6B7'} stroke={dark ? '#A67C37' : '#8E7854'} strokeWidth={0.8} />
      {routes.map((r, i) => (
        <path key={i} d={r.d} fill="none" stroke={dark ? '#D4B06A' : r.color} strokeWidth={2.5} strokeDasharray={r.dashed ? '6,3' : undefined} />
      ))}
      {pins.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r={5} fill={p.color || '#2B1E38'} stroke={dark ? '#fff' : 'none'} strokeWidth={dark ? 1.5 : 0} />
          {!dark && (
            <text
              x={p.x}
              y={p.y + (p.below ? 18 : -10)}
              textAnchor={p.x < 120 ? 'start' : p.x > W - 120 ? 'end' : 'middle'}
              fontSize={10}
              fontWeight="bold"
              fill={p.color || '#2B1E38'}
              style={{ paintOrder: 'stroke', stroke: '#E2ECF3', strokeWidth: 3 }}
            >
              {p.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

export function MapPlate({ plate }: { plate: Plate }) {
  return (
    <div className="p-4 rounded bg-parchment border border-gold/50 space-y-2">
      <div className="text-xs font-display uppercase tracking-wider text-plum font-bold text-center">{plate.title}</div>
      <MapSvg plate={plate} className="w-full h-auto rounded border border-gold/40" />
    </div>
  );
}
