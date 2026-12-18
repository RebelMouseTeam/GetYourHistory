import { NextResponse } from 'next/server';
import { answer } from '@/lib/historian';
import { bumpVisitor, getConversation, getOrCreateVisitor, listConversations, newConversation, saveConversation } from '@/lib/store';
import { visitorId } from '@/lib/visitor';
import { env, hasStripe } from '@/lib/config';
import { MAX_FREE_PICKS, quotaOf, type AnswerMeta } from '@/lib/types';
import { lastCandidates, pickMessage } from '@/lib/blocks';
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
  let pick: { n: number; name: string; years?: string; relation?: string } | undefined;
  if (body.pick != null) {
    // A tap is only free if it names a match we actually showed in this family's latest answer.
    const list = conv ? lastCandidates(conv.messages) : null;
    const n = Number(body.pick);
    const c = list && Number.isInteger(n) ? list[n - 1] : undefined;
    if (!conv || !c) return NextResponse.json({ error: 'That match is no longer available — please tap one from the latest list.' }, { status: 400 });
    if (conv.messages.filter((m) => m.pick).length >= MAX_FREE_PICKS) {
      return NextResponse.json({ error: `This family has reached ${MAX_FREE_PICKS} confirmed relatives — start a new family to keep exploring.` }, { status: 429 });
    }
    message = pickMessage(n, c);
    pick = { n, name: c.name, years: c.years, relation: c.relation };
  }
  if (!message) return NextResponse.json({ error: 'Please type a question.' }, { status: 400 });
  if (!pick && quotaOf(before).remaining <= 0) {
    return NextResponse.json({ error: 'no_questions_left', quota: quotaOf(before) }, { status: 402 });
  }

  if (!conv) conv = newConversation(vid, message);
  conv.messages.push({ role: 'user', content: message, at: new Date().toISOString(), ...(pick ? { pick } : {}) });

  // Typed questions are counted up front so parallel tabs can't exceed the limit; refunded on failure.
  const cost = pick ? 0 : 1;
  const after = cost ? await bumpVisitor(vid, cost, 0) : before;
  await saveConversation(conv);

  // Tell the historian who is already confirmed so it never lists them again.
  const confirmed = conv.messages.filter((m) => m.pick).map((m) => `- ${m.pick!.name}${m.pick!.years ? ` (${m.pick!.years})` : ''}${m.pick!.relation ? ` — ${m.pick!.relation}` : ''}`);
  const note = confirmed.length ? `Confirmed family so far (already researched — never list these as candidates again):\n${confirmed.join('\n')}` : '';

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
