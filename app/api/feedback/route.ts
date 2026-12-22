import { NextResponse } from 'next/server';
import { accountByVisitor } from '@/lib/accounts';
import { FEEDBACK_EMAIL } from '@/lib/free';
import { mailReady, sendMail } from '@/lib/mail';
import { visitorId } from '@/lib/visitor';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const recent = new Map<string, number[]>(); // light guard against a stuck button or a script

/** Beta feedback: { message, email?, page? } is emailed to the team. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const message = String(b.message || '').trim().slice(0, 4000);
  const email = String(b.email || '').trim().slice(0, 200);
  const page = String(b.page || '').slice(0, 300);
  if (message.length < 3) return NextResponse.json({ error: 'Please write a few words first.' }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ error: 'That email address doesn’t look right.' }, { status: 400 });
  const now = Date.now();
  const mine = (recent.get(vid) || []).filter((t) => now - t < 10 * 60_000);
  if (mine.length >= 5) return NextResponse.json({ error: 'Thank you. That’s a lot of notes in a few minutes; please try again shortly.' }, { status: 429 });
  recent.set(vid, [...mine, now]);
  if (!mailReady()) return NextResponse.json({ error: 'We couldn’t send that from here.', mailto: true }, { status: 503 });
  const acct = await accountByVisitor(vid).catch(() => null);
  const from = email || acct?.email || 'not given';
  const meta = [`From: ${from}`, acct?.email && acct.email !== from ? `Account: ${acct.email}` : '', page ? `Page: ${page}` : '', `Browser: ${(req.headers.get('user-agent') || '').slice(0, 200)}`].filter(Boolean);
  try {
    await sendMail(
      FEEDBACK_EMAIL,
      `Pastworthy beta feedback${from !== 'not given' ? ` from ${from}` : ''}`,
      `${message}\n\n—\n${meta.join('\n')}`,
      `<div style="font-family:Georgia,serif;color:#261D2D;max-width:560px"><p style="white-space:pre-wrap;font-size:16px;line-height:24px">${esc(message)}</p><hr style="border:none;border-top:1px solid #D1C4B2"><p style="font-size:13px;color:#54445E;line-height:20px">${meta.map(esc).join('<br>')}</p></div>`,
    );
  } catch (e) {
    console.error('feedback mail failed', e);
    return NextResponse.json({ error: 'We couldn’t send that just now.', mailto: true }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
