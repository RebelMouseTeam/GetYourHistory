import { NextResponse } from 'next/server';
import { accountByVisitor, updateProfile, UserError } from '@/lib/accounts';
import { dedupeFamilies } from '@/lib/families';
import { filmIdeas } from '@/lib/films';
import { familyData } from '@/lib/history';
import { owns, PRODUCTS, type ProductId } from '@/lib/products';
import { getConversation, listConversations, videoRequests } from '@/lib/store';
import { familyQuota, generationSpan } from '@/lib/types';
import { visitorId } from '@/lib/visitor';

export const dynamic = 'force-dynamic';

/** The signed-in home: profile, every family with its progress, and what they've bought. */
export async function GET() {
  const vid = await visitorId();
  const acct = await accountByVisitor(vid);
  if (!acct) return NextResponse.json({ signedIn: false });
  let list = await listConversations(vid);
  // Copies of the same family (same first question) are merged into the most complete one.
  const titles = list.map((c) => (c.title || '').toLowerCase().replace(/[^a-z0-9]/g, ''));
  if (titles.some((t, i) => t.length > 12 && titles.indexOf(t) !== i)) {
    await dedupeFamilies(vid).catch((e) => console.error('dedupe', e));
    list = await listConversations(vid);
  }
  const families = (
    await Promise.all(
      list.slice(0, 24).map(async (s) => {
        const conv = await getConversation(s.id, vid);
        if (!conv) return null;
        const { profiles, people, written } = familyData(conv.messages);
        const q = familyQuota(conv);
        const surname = (() => {
          const n = new Map<string, number>();
          for (const p of people) for (const w of p.name.split(/\s+/).slice(1)) if (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+$/.test(w)) n.set(w, (n.get(w) || 0) + 1);
          return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        })();
        const cover = profiles.flatMap((p) => p.media || []).find((m) => m.kind === 'portrait')?.url;
        const purchases = (conv.purchases || []).map((key) => {
          const [id, item] = key.split(':') as [ProductId, string | undefined];
          return { key, id, item: item || null, name: PRODUCTS[id]?.name || id };
        });
        // Films this family's history can carry, and the ones already asked for.
        const asked = await videoRequests(conv.id).catch(() => []);
        return {
          films: filmIdeas(profiles),
          filmsAsked: asked.filter((r) => r.status !== 'failed').map((r) => ({ what: r.person || 'family', at: r.created_at })),
          id: conv.id,
          title: surname ? `The ${surname} Family` : conv.title || 'Your family',
          started: conv.title,
          updated_at: conv.updated_at,
          people: people.length,
          generations: generationSpan(people),
          stories: profiles.reduce((n, p) => n + p.stories.length, 0),
          written: written.size,
          searched: q.used,
          limit: q.limit,
          remaining: q.remaining,
          cover,
          names: people.slice(0, 6).map((p) => p.name),
          purchases,
          canRead: owns(conv.purchases, 'doc_full'),
          canShare: owns(conv.purchases, 'share'),
        };
      }),
    )
  ).filter(Boolean);
  return NextResponse.json({ signedIn: true, email: acct.email, name: acct.display_name || '', bio: acct.bio || '', photo: acct.photo || '', since: acct.created_at, families });
}

/** Update the optional profile: { name?, bio?, photo? } (photo: small data URL or ''). */
export async function PATCH(req: Request) {
  const vid = await visitorId();
  const acct = await accountByVisitor(vid);
  if (!acct) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  try {
    await updateProfile(acct.id, { display_name: b.name, bio: b.bio, photo: b.photo });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
