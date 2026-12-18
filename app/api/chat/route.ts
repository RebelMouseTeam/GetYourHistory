import { NextResponse } from 'next/server';
import { answer } from '@/lib/historian';
import { bumpVisitor, getConversation, getOrCreateVisitor, listConversations, newConversation, saveConversation } from '@/lib/store';
import { visitorId } from '@/lib/visitor';
import { env, hasStripe } from '@/lib/config';
import { MAX_FREE_PICKS, confirmedPeople, quotaOf, type AnswerMeta, type ChatMessage, type Person } from '@/lib/types';
import { batchMessage, lastCandidates, pickMessage, type Candidate } from '@/lib/blocks';
import { defaultTier, isTier, tierList } from '@/lib/models';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Current counter, past conversations, and (optionally) one conversation. */
export async function GET(req: Request) {
  const vid = await visitorId();
  const v = await getOrCreateVisitor(vid);
  const cid = new URL(req.url).searchParams.get('c');
  const conversation = cid ? await getConversation(cid, vid) : null;
  return NextResponse.json({
    quota: quotaOf(v),
    conversations: await listConversations(vid),
    conversation,
    testBypass: env.allowTestBypass,
    // The model picker is a testing tool: shown only while tester mode is on.
    modelPicker: env.allowTestBypass,
    tiers: tierList(),
    defaultTier: defaultTier(),
    paymentsLive: hasStripe(),
  });
}

/**
 * Ask one question (counts 1) or confirm a match from the last list (`pick`: free).
 * Streams newline-delimited JSON events.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const tier = env.allowTestBypass && isTier(body.tier) ? body.tier : defaultTier();
  const vid = await visitorId();
  const before = await getOrCreateVisitor(vid);
  let conv = body.conversationId ? await getConversation(String(body.conversationId), vid) : null;

  let message = String(body.message || '').trim().slice(0, 4000);
  const extra: Partial<ChatMessage> = {};
  const person = (n: number, c: Candidate, generation?: number): Person => ({
    n, name: c.name, years: c.years, relation: c.relation, generation: generation ?? c.generation, details: c.details, source: c.source,
  });
  const isConfirm = body.pick != null || Array.isArray(body.keep);
  if (isConfirm) {
    // Confirmations are free only for matches we actually showed in this family's latest answer.
    const list = conv ? lastCandidates(conv.messages) : null;
    if (!conv || !list) return NextResponse.json({ error: 'Those matches are no longer available — please use the latest list.' }, { status: 400 });
    if (conv.messages.filter((m) => m.pick || m.batch).length >= MAX_FREE_PICKS) {
      return NextResponse.json({ error: `This family has reached ${MAX_FREE_PICKS} confirmation rounds — start a new family to keep exploring.` }, { status: 429 });
    }
    const valid = (x: unknown) => Number.isInteger(Number(x)) && Number(x) >= 1 && Number(x) <= list.length;
    if (body.pick != null) {
      if (!valid(body.pick)) return NextResponse.json({ error: 'That match is no longer available — please tap one from the latest list.' }, { status: 400 });
      const n = Number(body.pick);
      const first = confirmedPeople(conv.messages).length === 0; // choosing the starting person = generation 0
      message = pickMessage(n, list[n - 1]);
      extra.pick = person(n, list[n - 1], first ? 0 : undefined);
    } else {
      const keep: number[] = [...new Set<number>((body.keep as unknown[]).filter(valid).map(Number))];
      const removed: number[] = [...new Set<number>((Array.isArray(body.remove) ? (body.remove as unknown[]) : []).filter(valid).map(Number))].filter((n) => !keep.includes(n));
      if (!keep.length) return NextResponse.json({ error: 'Mark at least one relative as yours (✓) before submitting.' }, { status: 400 });
      message = batchMessage(keep.map((n) => list[n - 1]), removed.map((n) => list[n - 1]));
      extra.batch = { kept: keep.map((n) => person(n, list[n - 1])), removed: removed.map((n) => list[n - 1].name) };
    }
  }
  const pick = isConfirm;
  if (!message) return NextResponse.json({ error: 'Please type a question.' }, { status: 400 });
  if (!pick && quotaOf(before).remaining <= 0) {
    return NextResponse.json({ error: 'no_questions_left', quota: quotaOf(before) }, { status: 402 });
  }

  if (!conv) conv = newConversation(vid, message);
  conv.messages.push({ role: 'user', content: message, at: new Date().toISOString(), ...extra });

  // Typed questions are counted up front so parallel tabs can't exceed the limit; refunded on failure.
  const cost = pick ? 0 : 1;
  const after = cost ? await bumpVisitor(vid, cost, 0) : before;
  await saveConversation(conv);

  // Tell the historian who is already confirmed so it never lists them again.
  const tree = confirmedPeople(conv.messages);
  const rejected = conv.messages.flatMap((m) => m.batch?.removed || []);
  const note = [
    tree.length
      ? `Confirmed family so far (generation relative to the root; never list these as candidates again):\n${tree
          .map((p) => `- ${p.name}${p.years ? ` (${p.years})` : ''}${p.relation ? ` — ${p.relation}` : ''} [generation ${p.generation ?? '?'}]`)
          .join('\n')}`
      : '',
    rejected.length ? `Marked "Not our family" by the visitor (never list again): ${rejected.join('; ')}` : '',
  ].filter(Boolean).join('\n\n');

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + '\n'));
      send({ type: 'start', conversationId: conv!.id, quota: quotaOf(after) });
      let text = '';
      let meta: AnswerMeta | undefined;
      try {
        for await (const ev of answer(conv!.messages, tier, note)) {
          if (ev.type === 'delta') text += ev.text;
          if (ev.type === 'done') {
            meta = ev.meta;
            conv!.cost_usd = Number(conv!.cost_usd || 0) + ev.meta.cost;
          }
          send(ev);
        }
        if (!text.trim()) throw new Error('The historian returned an empty answer.');
        conv!.messages.push({ role: 'assistant', content: text, at: new Date().toISOString(), meta });
        conv!.updated_at = new Date().toISOString();
        await saveConversation(conv!);
      } catch (e: any) {
        console.error('chat failed', e);
        const refunded = cost ? await bumpVisitor(vid, -cost, 0).catch(() => after) : after;
        conv!.messages.pop();
        await saveConversation(conv!).catch(() => {});
        send({ type: 'error', text: 'Sorry — the archives didn’t answer that time. Nothing was counted. Please try again.', quota: quotaOf(refunded) });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}
