import { NextResponse } from 'next/server';
import { beginUploads, type BeginFile } from '@/lib/files';
import { needsAccount } from '@/lib/accounts';
import { visitorId } from '@/lib/visitor';
import { env, siteUrlFrom } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Step 1 of an upload: get one-time URLs so the browser can send files straight to private storage. */
export async function POST(req: Request) {
  const vid = await visitorId();
  if (await needsAccount(vid)) return NextResponse.json({ error: 'account_required' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const files: BeginFile[] = Array.isArray(body.files) ? body.files.slice(0, 20) : [];
  if (!files.length) return NextResponse.json({ error: 'No files.' }, { status: 400 });
  if (files.some((f) => Number(f.size) > 50 * 1024 * 1024)) return NextResponse.json({ error: 'Files must be under 50 MB each.' }, { status: 413 });
  try {
    const uploads = await beginUploads(vid, typeof body.conversationId === 'string' ? body.conversationId : null, files, siteUrlFrom(req));
    return NextResponse.json({ uploads, apikey: env.supabasePublishable });
  } catch (e: any) {
    console.error('begin upload failed', e);
    return NextResponse.json({ error: 'File storage isn’t available right now. Please try again.' }, { status: 503 });
  }
}
