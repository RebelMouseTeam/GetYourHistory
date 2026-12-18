import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { env } from '@/lib/config';
import { betaOn, deleteVisitor, myData, wipeAllOn, wipeEverything } from '@/lib/beta';
import { newId } from '@/lib/store';
import { setVisitor, visitorId } from '@/lib/visitor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const off = () => NextResponse.json({ error: 'Beta tools are turned off.' }, { status: 403 });

/** What this browser has stored, and which beta tools are on. */
export async function GET() {
  if (!betaOn()) return off();
  const vid = await visitorId();
  return NextResponse.json({ visitor: vid.slice(0, 6), mine: await myData(vid), wipeAll: wipeAllOn() });
}

/**
 * { action: 'fresh' }             new anonymous visitor in this browser; old data is kept
 * { action: 'delete' }            delete this visitor's data, then start fresh
 * { action: 'wipe', code }        delete ALL beta data (needs BETA_ADMIN_CODE), then start fresh
 */
export async function POST(req: Request) {
  if (!betaOn()) return off();
  const body = await req.json().catch(() => ({}));
  const vid = await visitorId();
  try {
    if (body.action === 'delete') await deleteVisitor(vid);
    else if (body.action === 'wipe') {
      if (!wipeAllOn()) return NextResponse.json({ error: 'Set BETA_ADMIN_CODE in Vercel to turn this on.' }, { status: 403 });
      const a = Buffer.from(String(body.code || ''));
      const b = Buffer.from(env.betaAdminCode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return NextResponse.json({ error: 'That admin code is wrong.' }, { status: 403 });
      await wipeEverything();
    } else if (body.action !== 'fresh') return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    await setVisitor(newId(12));
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error('beta', e);
    return NextResponse.json({ error: `Could not finish: ${String(e?.message || e).slice(0, 200)}` }, { status: 500 });
  }
}
