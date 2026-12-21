import { NextResponse } from 'next/server';
import { getConversation, saveConversation } from '@/lib/store';
import { confirmedPeople, type Person } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

/** Two entries are the same person: { conversationId, keep: {name, years?}, drop: {name, years?} }.
 *  The kept name is the only one shown from now on; the other is remembered quietly so searches
 *  recognise it and never offer that person again. Only this family is changed. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const conv = b.conversationId ? await getConversation(String(b.conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  const is = (p: { name: string; years?: string }, t: any) => p.name === String(t?.name || '') && (t?.years == null || (p.years || '') === String(t.years || ''));
  const tree = confirmedPeople(conv.messages);
  const keep = tree.find((p) => is(p, b.keep));
  const drop = tree.find((p) => is(p, b.drop));
  if (!keep || !drop || keep === drop) return NextResponse.json({ error: 'Pick two different people in this tree.' }, { status: 400 });
  const aka = [...new Set([...(keep.aka || []), drop.name, ...(drop.aka || [])])].filter((n) => n !== keep.name);
  // What the kept entry lacks is taken from the other one.
  const fill = (p: Person): Person => ({
    ...p,
    aka,
    years: p.years && /\d{4}/.test(p.years) ? p.years : drop.years && /\d{4}/.test(drop.years) ? drop.years : p.years,
    rel: p.rel || drop.rel,
    of: p.of || drop.of,
    of_pid: p.of_pid || drop.of_pid,
    relation: p.relation || drop.relation,
    interest: Math.max(p.interest ?? 0, drop.interest ?? 0) || undefined,
  });
  const relink = (p: Person): Person => ((p.of || '') === drop.name ? { ...p, of: keep.name, of_pid: keep.pid, relation: p.relation?.split(drop.name).join(keep.name) } : p);
  for (const m of conv.messages) {
    if (m.batch) m.batch.kept = m.batch.kept.filter((p) => !is(p, drop)).map((p) => (is(p, keep) ? fill(p) : relink(p)));
    if (m.pick) {
      if (is(m.pick, drop)) delete m.pick;
      else m.pick = is(m.pick, keep) ? fill(m.pick) : relink(m.pick);
    }
  }
  conv.updated_at = new Date().toISOString();
  await saveConversation(conv);
  return NextResponse.json({ ok: true, people: confirmedPeople(conv.messages).length });
}
