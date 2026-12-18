import { NextResponse } from 'next/server';
import { ArchiveOff, importGedcom, toCandidate } from '@/lib/archive';
import { extractFromFile, sign, type Extraction } from '@/lib/extract';
import { getUpload, readFile, updateUpload } from '@/lib/files';
import { needsAccount } from '@/lib/accounts';
import { getConversation } from '@/lib/store';
import { visitorId } from '@/lib/visitor';
import { env } from '@/lib/config';
import { defaultTier, isTier } from '@/lib/models';
import { confirmedPeople } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const IMAGE = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/**
 * Step 2 of an upload: { uploadId } — reads a file already in private storage.
 * Photos/scans/PDFs are read by AI; GEDCOM trees are merged into the archive.
 * The reading is saved with the upload, and a signed copy goes back for the chat. Free.
 */
export async function POST(req: Request) {
  const vid = await visitorId();
  if (await needsAccount(vid)) return NextResponse.json({ error: 'account_required' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const row = await getUpload(String(body.uploadId || ''), vid);
  if (!row) return NextResponse.json({ error: 'Upload not found — please try again.' }, { status: 404 });
  const name = row.filename;
  const tier = env.allowTestBypass && isTier(body.tier) ? body.tier : defaultTier();

  // Already read (same file uploaded before): reuse what we found, no new cost.
  if (row.status === 'read' && row.extraction) {
    const result = { ...(row.extraction as Extraction), cost: 0 };
    return NextResponse.json({ ok: true, result, sig: sign(result, vid), reused: true });
  }

  const conv = typeof body.conversationId === 'string' && body.conversationId ? await getConversation(body.conversationId, vid) : null;
  const tree = conv ? confirmedPeople(conv.messages) : [];
  const lower = name.toLowerCase();
  try {
    let result: Extraction;
    const original = await readFile(row.path_original!);
    const head = original.subarray(0, 4000).toString('utf8');
    const isGed = lower.endsWith('.ged') || lower.endsWith('.gedcom') || /^\s*\uFEFF?0\s+HEAD/m.test(head);
    if (isGed) {
      let text = original.toString('utf8');
      if (text.includes('\uFFFD')) text = original.toString('latin1');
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
      const mime = row.mime === 'application/pdf' || lower.endsWith('.pdf') ? 'application/pdf' : IMAGE.includes(row.mime || '') || row.path_web ? 'image' : '';
      if (!mime) throw new Error('please upload a photo (JPG, PNG), a PDF, or a GEDCOM (.ged) file.');
      // Photos are read from the web-size copy (cheaper, within AI image limits); PDFs from the original.
      const data = mime === 'image' && row.path_web ? await readFile(row.path_web) : original;
      const type = mime === 'application/pdf' ? 'application/pdf' : row.path_web ? 'image/jpeg' : row.mime!;
      if (data.length > 30 * 1024 * 1024) throw new Error('this file is too large for the reader (30 MB max).');
      result = await extractFromFile(data, type, name, tier, tree);
    }
    result.upload_id = row.id;
    result.thumb = !!row.path_thumb;
    result.people = result.people.map((p) => ({ ...p, upload_id: row.id }));
    await updateUpload(row.id, { status: 'read', kind: result.kind, title: result.title, extraction: result, conversation_id: conv?.id || row.conversation_id });
    return NextResponse.json({ ok: true, result, sig: sign(result, vid) });
  } catch (e: any) {
    await updateUpload(row.id, { status: 'failed' }).catch(() => {});
    if (e instanceof ArchiveOff) return NextResponse.json({ error: 'Family tree files can be imported once the archive is switched on.' }, { status: 503 });
    console.error('upload failed', name, e);
    return NextResponse.json({ error: `${name}: ${e?.message || 'we couldn’t read this file.'}` }, { status: 400 });
  }
}
