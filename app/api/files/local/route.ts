import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { hasSupabase } from '@/lib/config';
import { localPath, localToken } from '@/lib/files';

export const dynamic = 'force-dynamic';

// Local development only: stands in for Supabase Storage signed URLs.
function guard(req: Request, mode: 'put' | 'get') {
  if (hasSupabase()) return null;
  const u = new URL(req.url);
  const p = u.searchParams.get('p') || '';
  if (!p || u.searchParams.get('t') !== localToken(p, mode)) return null;
  return localPath(p);
}

export async function PUT(req: Request) {
  const full = guard(req, 'put');
  if (!full) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, Buffer.from(await req.arrayBuffer()));
  return NextResponse.json({ ok: true });
}

export async function GET(req: Request) {
  const full = guard(req, 'get');
  if (!full) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const buf = await fs.readFile(full).catch(() => null);
  if (!buf) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const type = full.endsWith('.jpg') ? 'image/jpeg' : full.endsWith('.png') ? 'image/png' : full.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream';
  return new Response(new Uint8Array(buf), { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=300' } });
}
