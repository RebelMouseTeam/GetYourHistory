import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Chat from '@/components/Chat';
import { accountByVisitor } from '@/lib/accounts';
import { VISITOR_COOKIE } from '@/lib/visitor';

export const dynamic = 'force-dynamic';

// Signed-in visitors coming back land on their family home; links into a family (?c=), a new
// family (?new=1), an invite (?from=), checkout returns and beta tools still open the app.
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const keys = ['c', 'new', 'from', 'paid', 'session_id', 'beta', 'stay'];
  if (!keys.some((k) => q[k] !== undefined)) {
    // Read-only here (a page can't set cookies): no visitor cookie means not signed in.
    const vid = (await cookies()).get(VISITOR_COOKIE)?.value;
    const acct = vid ? await accountByVisitor(vid).catch(() => null) : null;
    if (acct) redirect('/account');
  }
  return <Chat />;
}
