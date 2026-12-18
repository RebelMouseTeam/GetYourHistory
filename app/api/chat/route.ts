import { NextResponse } from 'next/server';
import { answer } from '@/lib/historian';
import { bumpVisitor, getConversation, getOrCreateVisitor, listConversations, newConversation, saveConversation } from '@/lib/store';
import { visitorId } from '@/lib/visitor';
import { env, hasStripe } from '@/lib/config';
import { quotaOf } from '@/lib/types';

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
    paymentsLive: hasStripe(),
  });
}

/** Ask one question. Streams newline-delimited JSON events. Counts 1 question. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const message = String(body.message || '').trim().slice(0, 4000);
  if (!message) return NextResponse.json({ error: 'Please type a question.' }, { status: 400 });

  const vid = await visitorId();
  const before = await getOrCreateVisitor(vid);
  if (quotaOf(before).remaining <= 0) {
    return NextResponse.json({ error: 'no_questions_left', quota: quotaOf(before) }, { status: 402 });
  }

  let conv = body.conversationId ? await getConversation(String(body.conversationId), vid) : null;
  if (!conv) conv = newConversation(vid, message);
  conv.messages.push({ role: 'user', content: message, at: new Date().toISOString() });

  // Count the question up front so parallel tabs can't exceed the limit; refunded on failure.
  const after = await bumpVisitor(vid, 1, 0);
  await saveConversation(conv);

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + '\n'));
      send({ type: 'start', conversationId: conv!.id, quota: quotaOf(after) });
      let text = '';
      try {
        for await (const ev of answer(conv!.messages)) {
          if (ev.type === 'delta') text += ev.text;
          if (ev.type === 'done') conv!.cost_usd = Number(conv!.cost_usd || 0) + ev.cost;
          send(ev);
        }
        if (!text.trim()) throw new Error('The historian returned an empty answer.');
        conv!.messages.push({ role: 'assistant', content: text, at: new Date().toISOString() });
        conv!.updated_at = new Date().toISOString();
        await saveConversation(conv!);
      } catch (e: any) {
        console.error('chat failed', e);
        const refunded = await bumpVisitor(vid, -1, 0).catch(() => after);
        conv!.messages.pop();
        await saveConversation(conv!).catch(() => {});
        send({ type: 'error', text: 'Sorry — the archives didn’t answer that time. Your question was not counted. Please try again.', quota: quotaOf(refunded) });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}
