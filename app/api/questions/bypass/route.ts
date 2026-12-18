import { NextResponse } from 'next/server';
import { env } from '@/lib/config';
import { bumpVisitor } from '@/lib/store';
import { visitorId } from '@/lib/visitor';
import { PACK_SIZE, quotaOf } from '@/lib/types';

// Testing only: adds 10 free questions. Disable with ALLOW_TEST_BYPASS=false.
export async function POST() {
  if (!env.allowTestBypass) return NextResponse.json({ error: 'Not available' }, { status: 403 });
  const v = await bumpVisitor(await visitorId(), 0, PACK_SIZE);
  return NextResponse.json({ quota: quotaOf(v) });
}
