import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { makeLoginCode, signIn, signInWithCode, signUp, UserError } from '@/lib/accounts';
import { mailReady, sendMail } from '@/lib/mail';
import { setVisitor, visitorId } from '@/lib/visitor';

export const dynamic = 'force-dynamic';

/** Can a sign-in code be emailed? (The option is hidden until email is set up.) */
export async function GET() {
  return NextResponse.json({ mail: mailReady() || (!process.env.VERCEL && process.env.NODE_ENV !== 'production') || process.env.MAIL_DEMO === '1' });
}

/** { action: 'signup' | 'signin' | 'signout' | 'code' | 'verify', email, password, code, newPassword } */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const vid = await visitorId();
  try {
    if (body.action === 'signout') {
      await setVisitor(crypto.randomBytes(12).toString('base64url'));
      return NextResponse.json({ ok: true });
    }
    const email = String(body.email || '');
    if (body.action === 'code') {
      // The answer is the same whether or not the email has an account.
      const made = await makeLoginCode(email);
      if (made) {
        if (mailReady()) {
          await sendMail(
            made.email,
            `${made.code} is your Pastworthy sign-in code`,
            `Your Pastworthy sign-in code is ${made.code}\n\nIt works once and expires in 10 minutes. If you didn't ask for it, you can ignore this email.`,
            `<div style="font-family:Georgia,serif;color:#261D2D;max-width:420px"><p style="font-size:16px">Your Pastworthy sign-in code is</p><p style="font-size:34px;letter-spacing:6px;font-weight:bold;margin:8px 0">${made.code}</p><p style="font-size:14px;color:#54445E">It works once and expires in 10 minutes. If you didn’t ask for it, you can ignore this email.</p></div>`,
          );
        } else if (process.env.MAIL_DEMO === '1') console.log('login code (demo)', made.email, made.code);
        else throw new UserError('We can’t send emails yet. Please try your password, or write to research@pastworthy.com.');
      }
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'verify') {
      const acct = await signInWithCode(email, String(body.code || ''), vid, body.newPassword ? String(body.newPassword) : undefined);
      if (acct.visitor_id !== vid) await setVisitor(acct.visitor_id);
      return NextResponse.json({ ok: true, email: acct.email });
    }
    const password = String(body.password || '');
    if (body.action !== 'signin' && body.ageOk !== true) throw new UserError('Please confirm you’re 18 or older, or have a parent or guardian’s OK.');
    const acct = body.action === 'signin' ? await signIn(email, password, vid) : await signUp(email, password, vid);
    if (acct.visitor_id !== vid) await setVisitor(acct.visitor_id);
    return NextResponse.json({ ok: true, email: acct.email });
  } catch (e: any) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error('account', e);
    return NextResponse.json({ error: 'Something went wrong — please try again.' }, { status: 500 });
  }
}
