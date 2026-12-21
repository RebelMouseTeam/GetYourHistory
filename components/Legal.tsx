import Link from 'next/link';
import { SiteFooter } from './Brand';
import SiteHeader from './SiteHeader';

// Privacy and Terms share one design (Figma "Privacy and Terms"): title, a two-way switch, then parts.

const PRIVACY: [string, string][] = [
  ['What we collect', 'The names, dates and places you tell us about your family, the photos and documents you choose to upload, your email address if you create an account, and basic technical information needed to keep the site working, such as a cookie that remembers your family on this device.'],
  ['Where the stories come from', 'We search public historical records and published sources — civil and church registers, censuses, immigration and military records, newspapers, obituaries and family histories — and link each fact to its source. We use what we find to build your family’s history and keep a shared archive so the same research isn’t repeated.'],
  ['How we use it', 'Only to research your family, write their stories, make the documents and films you ask for, and run your account. We don’t sell your information or use it for advertising. Payments are handled by Stripe; we never see or store your card number.'],
  ['Living people', 'Living relatives you add yourself are kept inside your family: they are not searched, not added to our shared archive, and left out of shared links unless you choose to include them. We never show street addresses, phone numbers or email addresses for anyone.'],
  ['Your choices', 'You can download what you’ve bought, ask us to correct a fact, or ask us to delete your account and your families at any time by writing to research@pastworthy.com. Shared links can be turned off on request.'],
];

const TERMS: [string, string][] = [
  ['Using Pastworthy', 'You can start a family for free. Each family includes 20 people searched; more can be added with a one-time purchase. Please only upload photos and documents you have the right to share.'],
  ['Who can use it', 'You need to be 18 or older, or have a parent or guardian’s permission. Pastworthy is not for children under 13.'],
  ['What you buy', 'Documents, films and share links are one-time purchases, not subscriptions. They’re yours to keep, print and share with your family. Prices are shown before you pay.'],
  ['About the research', 'Historical records can be incomplete or contradict each other. We show our sources and say when a match is uncertain, and you decide who is family. If something is wrong, tell us and we’ll correct it.'],
  ['Fair use', 'Please don’t use Pastworthy to harass anyone, to copy the site’s content in bulk, or to research people for purposes other than your own family history. We may suspend accounts that do.'],
];

export default function Legal({ kind }: { kind: 'privacy' | 'terms' }) {
  const parts = kind === 'privacy' ? PRIVACY : TERMS;
  const tab = (k: 'privacy' | 'terms', label: string) => (
    <Link
      href={`/${k}`}
      aria-current={kind === k ? 'page' : undefined}
      className={`inline-flex items-center gap-2 h-12 px-5 rounded font-semibold text-[17px] border ${kind === k ? 'bg-wine border-wine text-cream' : 'border-lilac text-ink hover:bg-raised'}`}
    >
      {kind === k && (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12l5 5L20 7" />
        </svg>
      )}
      {label}
    </Link>
  );
  return (
    <>
      <SiteHeader tone="light" />
      <main className="flex-1 bg-cream">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-10 lg:px-[120px] py-8 sm:py-14 grid lg:grid-cols-[400px_1fr] gap-8 lg:gap-16">
          <div>
            <h1 className="font-display font-semibold text-[40px] leading-[46px] sm:text-[46px] sm:leading-[52px] tracking-[-0.02em]">{kind === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}</h1>
            <div className="mt-6 flex gap-2">
              {tab('privacy', 'Privacy')}
              {tab('terms', 'Terms')}
            </div>
            <p className="mt-6 text-[14px] text-muted">Last updated: December 2026</p>
          </div>
          <div className="space-y-6 max-w-[640px]">
            {parts.map(([h, t]) => (
              <section key={h}>
                <h2 className="font-display font-semibold text-[26px] leading-[32px]">{h}</h2>
                <p className="mt-1.5 text-[17px] leading-[25px]">{t}</p>
              </section>
            ))}
            <p className="text-[15px] text-muted pt-2">
              Questions? Write to{' '}
              <a href="mailto:research@pastworthy.com" className="text-wine underline">
                research@pastworthy.com
              </a>
              .
            </p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
