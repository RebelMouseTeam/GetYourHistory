import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { signIn, signUp, UserError } from '@/lib/accounts';
import { setVisitor, visitorId } from '@/lib/visitor';

export const dynamic = 'force-dynamic';

/** { action: 'signup' | 'signin' | 'signout', email, password } */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const vid = await visitorId();
  try {
    if (body.action === 'signout') {
      await setVisitor(crypto.randomBytes(12).toString('base64url'));
      return NextResponse.json({ ok: true });
    }
    const email = String(body.email || '');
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
