import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/Chrome';
import { FREE_PEOPLE, PEOPLE_PACK, price } from '@/lib/products';

export const metadata: Metadata = {
  title: 'Pricing — GetYourHistory.com',
  description: `Start free with ${FREE_PEOPLE} people. Recover up to ${PEOPLE_PACK} more ancestors and relatives, with the stories of their lives, for ${price('people_100')}.`,
};

const STEPS = [
  { n: '1', title: 'Start with one name', text: 'A parent, a grandparent, even just a name and a place. We search the historical records for them.' },
  { n: '2', title: 'Confirm your people', text: 'We show you every relative we find. Tap ✓ on the ones you recognize, and we keep searching through their families.' },
  { n: '3', title: 'Discover their stories', text: 'Who they were, where they went, what they lived through. The surprises your family never knew.' },
  { n: '4', title: 'Share it with everyone', text: 'Send a beautiful document or film to the family group chat, or post it for the world to see.' },
];

const DOCS = [
  { id: 'doc_full' as const, title: 'The full family history', text: 'Every person and every branch of your family in one beautifully written document, with photos, records, maps and timelines.', badge: 'Best for sharing' },
  { id: 'doc_person' as const, title: 'One person’s story', text: 'The life of a single ancestor, written as a story with their pictures, places and timeline.' },
];
const VIDEOS = [
  { id: 'video_full' as const, title: 'The full family film', text: 'Your whole family’s history in one beautiful video, with a short biography of each person, generation by generation.', badge: 'Most loved' },
  { id: 'video_person' as const, title: 'One person’s film', text: 'A short video biography of one ancestor: their photos, their places and the story of their life.' },
];

const SHARE = [
  { icon: '💬', title: 'WhatsApp & family groups', text: 'Drop the PDF or video straight into the family chat.' },
  { icon: '📱', title: 'Instagram, Facebook & TikTok', text: 'Post the film to your own social accounts.' },
  { icon: '✉️', title: 'Email & print', text: 'Send the PDF to relatives, or print it for the ones who prefer paper.' },
];

const FAQ = [
  { q: 'What counts as one person?', a: 'Each relative you confirm with ✓ is one person searched. We then look through the records for their parents, children, spouses and siblings. Declining someone with ✕ is always free.' },
  { q: 'What do I get for free?', a: `Your first ${FREE_PEOPLE} people are free, with their stories, so you can see what we find before you pay anything.` },
  { q: 'Is it a subscription?', a: 'No. Everything is a one-time purchase. What you buy is yours to keep, download and share.' },
  { q: 'Does the full history include everyone’s individual story?', a: 'Yes. The full family document includes every person’s story, and the full family film includes every person’s video.' },
  { q: 'Where does the information come from?', a: 'Public historical records: civil and church registers, censuses, immigration and military records, newspapers, obituaries and published family histories. Every story links to its sources.' },
];

function Price({ id }: { id: Parameters<typeof price>[0] }) {
  return <span className="font-display text-2xl font-bold text-goldlight">{price(id)}</span>;
}

export default function PricingPage() {
  return (
    <>
      <header className="bg-charcoal text-ivory border-b border-gold/40 shadow-lg">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link href="/" aria-label="Home"><Logo /></Link>
          <Link href="/" className="text-xs sm:text-sm text-goldlight underline hover:text-white">Start your family →</Link>
        </div>
      </header>

      <main className="flex-1 w-full">
        {/* Hero */}
        <section className="bg-charcoal text-ivory">
          <div className="max-w-3xl mx-auto px-5 pt-12 pb-14 text-center">
            <p className="font-display text-xs tracking-[0.3em] uppercase text-goldlight">Simple pricing</p>
            <h1 className="font-display text-[2rem] leading-tight sm:text-5xl font-semibold mt-3">
              Recover up to {PEOPLE_PACK} lost relatives for {price('people_100')}
            </h1>
            <p className="font-serif italic text-xl sm:text-2xl text-ivory/85 mt-5 leading-relaxed">
              Their names, their lives, the places they came from and the surprises time has hidden. Start free with your first {FREE_PEOPLE} people.
            </p>
            <Link href="/" className="inline-block mt-8 px-7 py-3.5 rounded bg-teal text-white font-display font-bold tracking-wider uppercase text-sm hover:bg-teal/80">
              Start free →
            </Link>
          </div>
        </section>

        {/* Finding people */}
        <section className="max-w-5xl mx-auto px-5 py-12">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-charcoal text-center">Find your people</h2>
          <div className="grid sm:grid-cols-2 gap-5 mt-8">
            <div className="rounded-lg border border-gold/50 bg-white p-6">
              <p className="font-display text-xs tracking-[0.25em] uppercase text-gold">To begin</p>
              <p className="font-display text-4xl font-bold text-charcoal mt-2">Free</p>
              <p className="text-charcoal/80 mt-1">Your first {FREE_PEOPLE} people</p>
              <ul className="mt-5 space-y-2 text-charcoal/85">
                <li>✓ Search the records for {FREE_PEOPLE} relatives</li>
                <li>✓ Their stories, photos and records</li>
                <li>✓ Your family tree, generation by generation</li>
                <li>✓ No card needed</li>
              </ul>
            </div>
            <div className="relative rounded-lg border-2 border-gold bg-plum text-ivory p-6 shadow-xl">
              <span className="absolute -top-3 right-5 bg-goldlight text-charcoal text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full">Best value</span>
              <p className="font-display text-xs tracking-[0.25em] uppercase text-goldlight">Keep discovering</p>
              <p className="mt-2"><span className="font-display text-4xl font-bold">{price('people_100')}</span></p>
              <p className="text-ivory/80 mt-1">Up to {PEOPLE_PACK} more people · about 4¢ each</p>
              <ul className="mt-5 space-y-2 text-ivory/90">
                <li>✓ Go back generation after generation</li>
                <li>✓ Find the cousins and branches you never knew</li>
                <li>✓ The context of their lives: wars, migrations, trades, towns</li>
                <li>✓ One-time payment, not a subscription</li>
              </ul>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="bg-parchment border-y border-gold/30">
          <div className="max-w-5xl mx-auto px-5 py-12">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-charcoal text-center">How it works</h2>
            <ol className="grid sm:grid-cols-4 gap-6 mt-8">
              {STEPS.map((s) => (
                <li key={s.n} className="text-center sm:text-left">
                  <span className="inline-flex w-10 h-10 items-center justify-center rounded-full bg-charcoal text-goldlight font-display font-bold">{s.n}</span>
                  <h3 className="font-display font-semibold text-charcoal mt-3">{s.title}</h3>
                  <p className="text-charcoal/80 mt-1 text-[15px] leading-relaxed">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Keepsakes */}
        <section className="max-w-5xl mx-auto px-5 py-12">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-charcoal text-center">Keepsakes to share</h2>
          <p className="font-serif italic text-xl text-charcoal/75 text-center mt-2">Turn what you find into something your whole family will treasure.</p>

          {[{ label: '🎬 Family films', items: VIDEOS }, { label: '📄 Documents & presentations (PDF)', items: DOCS }].map((group) => (
            <div key={group.label} className="mt-10">
              <h3 className="font-display text-lg font-semibold text-plum">{group.label}</h3>
              <div className="grid sm:grid-cols-2 gap-5 mt-4">
                {group.items.map((it) => (
                  <div key={it.id} className="relative rounded-lg bg-charcoal text-ivory p-6 border border-gold/40">
                    {'badge' in it && it.badge && (
                      <span className="absolute -top-3 right-5 bg-goldlight text-charcoal text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full">{it.badge}</span>
                    )}
                    <div className="flex items-baseline justify-between gap-3">
                      <h4 className="font-display font-semibold text-lg">{it.title}</h4>
                      <Price id={it.id} />
                    </div>
                    <p className="text-ivory/80 mt-2 leading-relaxed">{it.text}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <p className="text-center text-charcoal/70 mt-6 text-sm">The full family history and the full family film include every person&apos;s individual story.</p>
        </section>

        {/* Sharing */}
        <section className="bg-plum text-ivory">
          <div className="max-w-5xl mx-auto px-5 py-12 text-center">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold">Made to be shared</h2>
            <p className="font-serif italic text-xl text-ivory/85 mt-2">Download a PDF or a video in one tap, then send it anywhere.</p>
            <div className="grid sm:grid-cols-3 gap-5 mt-8">
              {SHARE.map((s) => (
                <div key={s.title} className="rounded-lg border border-gold/40 bg-white/5 p-5">
                  <div className="text-3xl">{s.icon}</div>
                  <h3 className="font-display font-semibold mt-2">{s.title}</h3>
                  <p className="text-ivory/80 mt-1 text-[15px]">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="max-w-3xl mx-auto px-5 py-12">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-charcoal text-center">Questions</h2>
          <div className="mt-6 divide-y divide-gold/30 border-y border-gold/30">
            {FAQ.map((f) => (
              <details key={f.q} className="py-4 group">
                <summary className="cursor-pointer font-semibold text-charcoal list-none flex justify-between gap-3">
                  {f.q}<span className="text-gold group-open:rotate-45 transition-transform">＋</span>
                </summary>
                <p className="text-charcoal/80 mt-2 leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="bg-charcoal text-ivory">
          <div className="max-w-3xl mx-auto px-5 py-14 text-center">
            <h2 className="font-display text-2xl sm:text-4xl font-semibold leading-tight">Recover the stories your family forgot</h2>
            <p className="text-ivory/80 mt-3">Your first {FREE_PEOPLE} people are free.</p>
            <Link href="/" className="inline-block mt-7 px-7 py-3.5 rounded bg-teal text-white font-display font-bold tracking-wider uppercase text-sm hover:bg-teal/80">
              Start your family →
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}
