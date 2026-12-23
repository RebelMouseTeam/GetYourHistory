import { after, NextResponse } from 'next/server';
import { needsAccount } from '@/lib/accounts';
import { importGedcom } from '@/lib/archive';
import { getUpload, readFile, updateUpload } from '@/lib/files';
import { parseGedcom } from '@/lib/gedcom';
import { getConversationById, newConversation, saveConversation } from '@/lib/store';
import { IMPORT_MAX, plainProfiles, tellProfiles, treeFromGedcom } from '@/lib/treeimport';
import type { ChatMessage } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const block = (profiles: unknown[]) => '```profiles\n' + JSON.stringify(profiles) + '\n```';

/** "I've already done my research": { uploadId, root? } — a family tree file (GEDCOM) already in private storage
 *  becomes a whole family at once: everyone confirmed, nothing to search, stories written from the file's own notes. */
export async function POST(req: Request) {
  const vid = await visitorId();
  if (await needsAccount(vid)) return NextResponse.json({ error: 'account_required' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const row = await getUpload(String(body.uploadId || ''), vid);
  if (!row?.path_original) return NextResponse.json({ error: 'Upload not found. Please try again.' }, { status: 404 });
  const buf = await readFile(row.path_original);
  let text = buf.toString('utf8');
  if (text.includes('\uFFFD')) text = buf.toString('latin1');
  if (!/^\s*\uFEFF?0\s+HEAD/m.test(text.slice(0, 2000))) return NextResponse.json({ error: 'That doesn’t look like a family tree file (GEDCOM, ending in .ged).' }, { status: 400 });
  const ged = parseGedcom(text);
  if (!ged.individuals.length) return NextResponse.json({ error: 'We found no people in that file.' }, { status: 400 });
  const tree = treeFromGedcom(ged, typeof body.root === 'string' ? body.root.slice(0, 120) : undefined);
  const plain = plainProfiles(ged, tree);
  const now = () => new Date().toISOString();
  const count = tree.people.length + 1;
  const conv = newConversation(vid, tree.root.name);
  const note = `Your tree is rebuilt from ${row.filename}: ${count} people across ${tree.generations} generations${tree.total > count ? ` (the ${count} closest relatives of ${tree.root.name}, out of ${tree.total.toLocaleString()} in the file)` : ''}. Nothing needed searching, because this is your own research.`;
  const messages: ChatMessage[] = [
    { role: 'user', content: `I’ve already done my research: ${row.filename}`, at: now(), pick: tree.root },
    { role: 'assistant', content: note, at: now() },
    { role: 'user', content: `Added ${tree.people.length} relatives from ${row.filename}`, at: now(), batch: { kept: tree.people, removed: [] } },
    { role: 'assistant', content: `${plain.length ? `Your file says something more than names and dates about ${plain.length} of them.` : 'Your file holds names and dates. Stories come from notes, documents and photos you upload, or from a search.'}\n\n${block(plain)}`, at: now() },
  ];
  conv.messages = messages;
  await saveConversation(conv);
  await updateUpload(row.id, { status: 'read', kind: 'family tree file', title: row.filename, conversation_id: conv.id }).catch(() => {});

  // Behind the answer: the notes are retold as proper stories, and the tree is added to the archive.
  after(async () => {
    try {
      const told = await tellProfiles(ged, tree, plain);
      if (told !== plain) {
        const fresh = await getConversationById(conv.id);
        const at = fresh?.messages.findIndex((m) => m.role === 'assistant' && m.content.includes('```profiles'));
        if (fresh && at != null && at >= 0) {
          // Pictures or answers saved meanwhile are kept: only people still as we first wrote them are retold.
          const cur = JSON.parse(/```profiles\n([\s\S]*?)\n```/.exec(fresh.messages[at].content)?.[1] || '[]') as { name: string; media?: unknown[]; mediaTried?: boolean }[];
          const merged = told.map((t) => ({ ...t, media: cur.find((c) => c.name === t.name)?.media as never, mediaTried: cur.find((c) => c.name === t.name)?.mediaTried }));
          fresh.messages[at].content = fresh.messages[at].content.replace(/```profiles\n[\s\S]*?\n```/, () => block(merged));
          await saveConversation(fresh);
        }
      }
    } catch (e) {
      console.error('tree-import: stories', e);
    }
    await importGedcom(text, vid, row.filename).catch((e) => console.error('tree-import: archive', e?.message || e));
  });
  return NextResponse.json({ ok: true, conversationId: conv.id, root: tree.root.name, people: count, inFile: tree.total, generations: tree.generations, withStories: plain.length, cut: tree.total > count ? IMPORT_MAX : 0 });
}
