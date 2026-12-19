import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/Chrome';
import { FREE_PEOPLE, PEOPLE_PACK, SMALL_PACK, price } from '@/lib/products';

export const metadata: Metadata = {
  title: 'Pricing — GetYourHistory.com',
  description: `Biography research: ${FREE_PEOPLE} people free, ${PEOPLE_PACK} more for ${price('people_100')}. Family videos and documents to share.`,
};

type Row = { label: string; note?: string; price: string; best?: boolean };

const GROUPS: { icon: string; title: string; sub: string; rows: Row[] }[] = [
  {
    icon: '🔎',
    title: 'Biography research',
    sub: 'We search the records for each person and write their biography.',
    rows: [
      { label: `First ${FREE_PEOPLE} people`, price: 'Free' },
      { label: `${SMALL_PACK} more people`, price: price('people_20') },
      { label: `${PEOPLE_PACK} more people`, note: 'about 4¢ each', price: price('people_100'), best: true },
    ],
  },
  {
    icon: '🎬',
    title: 'Family videos',
    sub: 'Beautiful films to share. Preview free, download if you love it.',
    rows: [
      { label: 'Download: one person', price: price('video_person') },
      { label: 'Download: whole family', note: 'includes every person', price: price('video_full'), best: true },
    ],
  },
  {
    icon: '📖',
    title: 'Family documents',
    sub: 'PDFs and presentations to download, print or send.',
    rows: [
      { label: 'Share with your family', note: 'a private link for WhatsApp, email or text', price: price('share') },
      { label: 'One person', price: price('doc_person') },
      { label: 'Whole family', note: 'every branch, every person', price: price('doc_full'), best: true },
    ],
  },
];

const STEPS = [
  ['Start with one name', 'A parent or grandparent, even just a name and a place.'],
  ['Confirm your people', 'Tap ✓ on the relatives you recognize. We keep searching their families.'],
  ['Read their biographies', 'Their lives, their places and the surprises your family never knew.'],
  ['Share it', 'Send the video or PDF to the family WhatsApp group, or post it on your socials.'],
];

const FAQ = [
  ['What counts as one person?', 'Each relative you confirm with ✓. Declining with ✕ is always free.'],
  ['Is it a subscription?', 'No. Everything is a one-time purchase, yours to keep and share.'],
  ['How do I share?', 'Download a PDF or a video in one tap and send it anywhere: WhatsApp, Instagram, Facebook, TikTok or email.'],
];

export default function PricingPage() {
  return (
    <>
      <header className="bg-charcoal text-ivory border-b border-gold/40 shadow-lg">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link href="/" aria-label="Home"><Logo /></Link>
          <Link href="/" className="text-xs sm:text-sm text-goldlight underline hover:text-white">Start free →</Link>
        </div>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-8">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-charcoal text-center">Pricing</h1>
        <p className="text-center text-charcoal/75 mt-2">Start free. Pay only for what you want. No subscription.</p>

        {/* Price list */}
        <div className="mt-7 space-y-5">
          {GROUPS.map((g) => (
            <section key={g.title} className="rounded-xl bg-white border border-gold/40 shadow-sm overflow-hidden">
              <div className="bg-charcoal text-ivory px-5 py-3">
                <h2 className="font-display font-semibold text-lg">{g.icon} {g.title}</h2>
                <p className="text-sm text-ivory/70">{g.sub}</p>
              </div>
              <ul className="divide-y divide-gold/20">
                {g.rows.map((r) => (
                  <li key={r.label} className={`flex items-center justify-between gap-3 px-5 py-3.5 ${r.best ? 'bg-goldlight/15' : ''}`}>
                    <div>
                      <span className="font-semibold text-charcoal">{r.label}</span>
                      {r.note && <span className="block text-xs text-charcoal/60">{r.note}</span>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {r.best && <span className="text-[10px] font-bold uppercase tracking-wider bg-goldlight text-charcoal px-2 py-0.5 rounded-full">Best value</span>}
                      <span className={`font-display text-xl font-bold ${r.price === 'Free' ? 'text-teal' : 'text-charcoal'}`}>{r.price}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="text-center mt-7">
          <Link href="/" className="inline-block px-7 py-3.5 rounded bg-teal text-white font-display font-bold tracking-wider uppercase text-sm hover:bg-teal/80">
            Start free →
          </Link>
        </div>

        {/* How it works */}
        <section className="mt-12">
          <h2 className="font-display text-2xl font-semibold text-charcoal text-center">How it works</h2>
          <ol className="mt-5 space-y-4">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="shrink-0 inline-flex w-9 h-9 items-center justify-center rounded-full bg-charcoal text-goldlight font-display font-bold">{i + 1}</span>
                <div>
                  <h3 className="font-semibold text-charcoal">{t}</h3>
                  <p className="text-charcoal/75 text-[15px]">{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* FAQ */}
        <section className="mt-12 mb-4">
          <h2 className="font-display text-2xl font-semibold text-charcoal text-center">Questions</h2>
          <div className="mt-4 divide-y divide-gold/30 border-y border-gold/30">
            {FAQ.map(([q, a]) => (
              <details key={q} className="py-3.5 group">
                <summary className="cursor-pointer font-semibold text-charcoal list-none flex justify-between gap-3">
                  {q}<span className="text-gold group-open:rotate-45 transition-transform">＋</span>
                </summary>
                <p className="text-charcoal/80 mt-2">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
