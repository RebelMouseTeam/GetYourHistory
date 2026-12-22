import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/Brand';
import SiteHeader from '@/components/SiteHeader';

export const metadata: Metadata = {
  title: 'About us — Pastworthy',
  description: 'Pastworthy is made by Andrea Berry and Eva Berry: a technologist and a historian, building family histories from public records.',
};

// Who we are. To add a portrait, put the image in /public and set `photo` to its path.
const PEOPLE: { name: string; role: string; photo?: string; bio: string[]; link?: { href: string; label: string } }[] = [
  {
    name: 'Andrea Berry',
    role: 'Technology',
    photo: '/about/andrea.jpg',
    bio: [
      'Andrea Berry is the founder and CEO of RebelMouse, a creative agency and AI-enabled CMS platform for enterprise brands and media companies. The platform reaches 160 million people monthly.',
      'Before launching RebelMouse, Andrea was CTO of The Huffington Post. She is on the Consumer Advisory Board for American Express and is an advisor to Lerer Hippeau Ventures.',
      'Andrea is proudly and openly transgender. She lives with her wife and four kids in Brooklyn, New York.',
    ],
    link: { href: 'mailto:andrea@rebelmouse.com', label: 'andrea@rebelmouse.com' },
  },
  {
    name: 'Eva Berry',
    role: 'History',
    photo: '/about/eva.jpg',
    bio: ['Eva Berry is a historian and a student of history and international relations at the University of St Andrews.'],
  },
];

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('');

export default function AboutPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 w-full bg-cream text-ink">
        <section className="bg-ink text-cream">
          <div className="max-w-3xl mx-auto px-6 py-14 sm:py-20">
            <p className="font-mono text-[12px] tracking-[0.25em] uppercase text-rose">About us</p>
            <h1 className="font-display font-semibold text-[38px] leading-[44px] sm:text-[52px] sm:leading-[58px] mt-3">Who we are</h1>
            <p className="mt-4 text-[18px] leading-[28px] text-goldlight max-w-xl">
              Pastworthy finds the people in your family’s past and tells their stories from public records. It is made by two people: a technologist and a historian.
            </p>
          </div>
        </section>

        <section className="max-w-3xl mx-auto px-6 py-12 sm:py-16 space-y-12 sm:space-y-16">
          {PEOPLE.map((p, i) => (
            <article key={p.name} className={`flex flex-col gap-6 sm:gap-10 sm:items-start ${i % 2 ? 'sm:flex-row-reverse' : 'sm:flex-row'}`}>
              {/* An old-photograph frame: the portrait when there is one, their initials until then. */}
              <div className="shrink-0 w-full max-w-[220px] mx-auto sm:mx-0">
                <div className="p-2.5 bg-white shadow-[0_10px_30px_rgba(38,29,45,0.18)] border border-line" style={{ transform: `rotate(${i % 2 ? 1.5 : -1.5}deg)` }}>
                  {p.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.photo} alt={p.name} className="w-full aspect-[4/5] object-cover" style={{ filter: 'sepia(.2)' }} />
                  ) : (
                    <div className="w-full aspect-[4/5] bg-raised flex items-center justify-center" aria-hidden>
                      <span className="font-display font-semibold text-[64px] text-ink/35">{initials(p.name)}</span>
                    </div>
                  )}
                  <p className="pt-2.5 pb-1 text-center font-mono text-[11px] tracking-[0.2em] uppercase text-muted">{p.role}</p>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display font-semibold text-[30px] leading-[36px]">{p.name}</h2>
                <div className="mt-2 h-px w-16 bg-wine" aria-hidden />
                {p.bio.map((t, k) => (
                  <p key={k} className="mt-4 text-[17px] leading-[27px] text-ink">{t}</p>
                ))}
                {p.link && (
                  <p className="mt-4">
                    <a href={p.link.href} className="text-wine font-semibold underline">{p.link.label}</a>
                  </p>
                )}
              </div>
            </article>
          ))}
        </section>

        <section className="bg-raised">
          <div className="max-w-3xl mx-auto px-6 py-12 text-center">
            <h2 className="font-display font-semibold text-[26px] leading-[32px]">Find your own family’s story</h2>
            <p className="mt-2 text-[16px] leading-[24px] text-muted">Start with one person. Your first 20 searches are free.</p>
            <Link href="/?new=1" className="inline-block mt-5 px-6 py-3 rounded-lg bg-wine hover:bg-winehover text-cream font-semibold">Start a family tree</Link>
            <p className="mt-5 text-[15px] text-muted">Questions? Write to <a className="text-wine underline" href="mailto:research@pastworthy.com">research@pastworthy.com</a></p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
