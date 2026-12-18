import { NextResponse } from 'next/server';
import { ArchiveOff, importGedcom } from '@/lib/archive';
import { visitorId } from '@/lib/visitor';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_BYTES = 15 * 1024 * 1024;

/** Upload a GEDCOM (.ged) family tree (e.g. exported from Ancestry). Every person is merged into the archive. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') return NextResponse.json({ error: 'Please choose a .ged file.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'That file is over 15 MB. Please export a smaller branch of your tree.' }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());
  // GEDCOM is usually UTF-8; older exports may be ANSEL/Latin-1. Fall back to Latin-1 if UTF-8 has errors.
  let text = buf.toString('utf8');
  if (text.includes('\uFFFD')) text = buf.toString('latin1');
  if (!/^\s*\uFEFF?0\s+HEAD/m.test(text.slice(0, 2000))) return NextResponse.json({ error: 'That doesn’t look like a GEDCOM file. In Ancestry: Trees → Tree settings → Export tree.' }, { status: 400 });
  try {
    const result = await importGedcom(text, vid, file.name);
    return NextResponse.json({ ok: true, ...result });
  } catch (e: any) {
    if (e instanceof ArchiveOff) return NextResponse.json({ error: 'The family archive isn’t switched on yet.' }, { status: 503 });
    console.error('gedcom import failed', e);
    return NextResponse.json({ error: e?.message || 'Import failed.' }, { status: 400 });
  }
}
