import { NextResponse } from 'next/server';
import { applyFacts, type Facts } from '@/lib/blocks';
import { getConversation, saveConversation } from '@/lib/store';
import { confirmedPeople } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

/** Fix a detail on someone already in the tree: { conversationId, name, years?, edits }.
 *  The correction lives in this family only; the shared archive keeps what the records say. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const conv = b.conversationId ? await getConversation(String(b.conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  const name = String(b.name || '').toLowerCase();
  const years = String(b.years || '');
  const is = (p: { name: string; years?: string }) => p.name.toLowerCase() === name && (!years || (p.years || '') === years);
  let hit = false;
  let newName = '';
  for (const m of conv.messages) {
    if (m.batch)
      m.batch.kept = m.batch.kept.map((p) => {
        if (!is(p)) return p;
        hit = true;
        const f = applyFacts(p, b.edits as Facts);
        newName = f.name;
        return f;
      });
    if (m.pick && is(m.pick)) {
      hit = true;
      m.pick = applyFacts(m.pick, b.edits as Facts);
      newName = m.pick.name;
    }
  }
  if (!hit) return NextResponse.json({ error: 'That person isn’t in this tree.' }, { status: 404 });
  // A changed name: keep everyone linked to them ("Father of …") pointing at the new name.
  if (newName && newName.toLowerCase() !== name) {
    const swap = (t?: string) => (t ? t.replace(new RegExp(String(b.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), newName) : t);
    for (const m of conv.messages) {
      if (m.batch) m.batch.kept = m.batch.kept.map((p) => ((p.of || '').toLowerCase() === name ? { ...p, of: newName, relation: swap(p.relation) } : p));
      if (m.pick && (m.pick.of || '').toLowerCase() === name) m.pick = { ...m.pick, of: newName, relation: swap(m.pick.relation) };
    }
  }
  conv.updated_at = new Date().toISOString();
  await saveConversation(conv);
  return NextResponse.json({ ok: true, people: confirmedPeople(conv.messages).length });
}
