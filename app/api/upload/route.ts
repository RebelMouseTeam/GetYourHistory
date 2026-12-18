import { NextResponse } from 'next/server';
import { gunzipSync } from 'zlib';
import { ArchiveOff, importGedcom, toCandidate } from '@/lib/archive';
import { extractFromFile, sign, type Extraction } from '@/lib/extract';
import { getConversation } from '@/lib/store';
import { visitorId } from '@/lib/visitor';
import { env } from '@/lib/config';
import { defaultTier, isTier } from '@/lib/models';
import { confirmedPeople } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const IMAGE = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/**
 * Reads ONE uploaded file (the browser sends files one at a time, so each stays under
 * Vercel's request limit): photos/scans/PDFs are read by AI; GEDCOM trees are merged into
 * the archive. Returns a signed result the chat turns into cards. Free for the visitor.
 */
export async function POST(req: Request) {
  const vid = await visitorId();
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') return NextResponse.json({ error: 'No file received.' }, { status: 400 });
  const name = String(form?.get('name') || file.name || 'upload').slice(0, 120);
  const gz = form?.get('gzip') === '1';
  const tierRaw = form?.get('tier');
  const tier = env.allowTestBypass && isTier(tierRaw) ? tierRaw : defaultTier();
  const cid = form?.get('conversationId');
  const conv = typeof cid === 'string' && cid ? await getConversation(cid, vid) : null;
  const tree = conv ? confirmedPeople(conv.messages) : [];

  let buf = Buffer.from(await file.arrayBuffer());
  if (gz) {
    try {
      buf = gunzipSync(buf, { maxOutputLength: 60 * 1024 * 1024 });
    } catch {
      return NextResponse.json({ error: `${name}: couldn’t unpack the file.` }, { status: 400 });
    }
  }
  const lower = name.toLowerCase();
  const head = buf.subarray(0, 4000).toString('utf8');
  const isGed = lower.endsWith('.ged') || lower.endsWith('.gedcom') || /^\s*\uFEFF?0\s+HEAD/m.test(head);

  try {
    let result: Extraction;
    if (isGed) {
      let text = buf.toString('utf8');
      if (text.includes('\uFFFD')) text = buf.toString('latin1');
      const r = await importGedcom(text, vid, name);
      result = {
        file: name,
        kind: 'family tree file',
        title: `${r.source ? `${r.source} — ` : ''}${name}`,
        summary: `Your tree has **${r.individuals.toLocaleString()} people** and ${r.families.toLocaleString()} families. ${r.merged ? `${r.merged.toLocaleString()} were already in our archive and were merged; ` : ''}${r.created.toLocaleString()} were added. Who is this tree about? Tap the starting person — their relatives from your file will appear instantly, free.`,
        people: r.starters.map((p) => toCandidate(p)),
        stories: [],
        imported: { individuals: r.individuals, families: r.families, created: r.created, merged: r.merged },
        cost: 0,
      };
    } else {
      const mime = file.type === 'application/pdf' || lower.endsWith('.pdf') ? 'application/pdf' : IMAGE.includes(file.type) ? file.type : '';
      if (!mime) return NextResponse.json({ error: `${name}: please upload a photo (JPG, PNG), a PDF, or a GEDCOM (.ged) file.` }, { status: 415 });
      if (buf.length > 4.4 * 1024 * 1024) return NextResponse.json({ error: `${name} is too large — please keep PDFs under 4 MB.` }, { status: 413 });
      result = await extractFromFile(buf, mime, name, tier, tree);
    }
    return NextResponse.json({ ok: true, result, sig: sign(result, vid) });
  } catch (e: any) {
    if (e instanceof ArchiveOff) return NextResponse.json({ error: 'Family tree files can be imported once the archive is switched on.' }, { status: 503 });
    console.error('upload failed', name, e);
    return NextResponse.json({ error: `${name}: ${e?.message || 'we couldn’t read this file.'}` }, { status: 400 });
  }
}
