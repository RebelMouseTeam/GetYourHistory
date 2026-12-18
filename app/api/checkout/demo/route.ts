import { NextResponse } from 'next/server';
import { env, hasStripe } from '@/lib/config';
import { isSku } from '@/lib/pricing';
import { getProject, grantEntitlement, newId } from '@/lib/store';

// $0 team demo unlock. Only available while Stripe is not configured.
export async function POST(req: Request) {
  if (hasStripe() || !env.allowDemoUnlock) return NextResponse.json({ error: 'Not available' }, { status: 403 });
  const { projectId, sku } = await req.json().catch(() => ({}));
  if (!isSku(sku)) return NextResponse.json({ error: 'Unknown edition' }, { status: 400 });
  const p = await getProject(String(projectId || ''));
  if (!p?.story) return NextResponse.json({ error: 'Story not ready yet' }, { status: 400 });
  await grantEntitlement(p.id, sku, `demo_${newId()}`);
  return NextResponse.json({ ok: true });
}
