import { NextResponse } from 'next/server';
import { getUpload, viewUrl } from '@/lib/files';
import { visitorId } from '@/lib/visitor';
import { siteUrlFrom } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Opens one of your own uploaded files (?id=…&v=thumb|web|original) through a 5-minute private link. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const vid = await visitorId();
  const row = await getUpload(u.searchParams.get('id') || '', vid);
  if (!row) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const v = u.searchParams.get('v');
  const p = (v === 'thumb' && row.path_thumb) || (v === 'web' && row.path_web) || row.path_original;
  if (!p) return NextResponse.json({ error: 'not found' }, { status: 404 });
  try {
    return NextResponse.redirect(await viewUrl(p, siteUrlFrom(req)), 302);
  } catch {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
}
