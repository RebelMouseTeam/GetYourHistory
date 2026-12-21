'use client';

import Link from 'next/link';
import { useState } from 'react';
import { NAV, Wordmark } from './Brand';

/** Header for the pages outside the app (pricing, account, privacy): wordmark, links, full-screen menu. */
export default function SiteHeader({ tone = 'dark', right }: { tone?: 'dark' | 'light'; right?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const dark = tone === 'dark';
  return (
    <>
      <header className={`${dark ? 'bg-ink text-cream border-lilac/40' : 'bg-cream text-ink border-line'} border-b`}>
        <div className="max-w-[1200px] mx-auto px-5 sm:px-10 h-16 flex items-center justify-between gap-3">
          <Link href="/" aria-label="GetYourHistory home">
            <Wordmark tone={dark ? 'light' : 'dark'} size={26} />
          </Link>
          <nav className="flex items-center gap-1 sm:gap-6 text-[15px]">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="hidden md:inline hover:text-rose">
                {n.label}
              </Link>
            ))}
            {right ?? (
              <Link href="/account" className="hidden md:inline font-semibold hover:text-rose">
                Sign in
              </Link>
            )}
            <button onClick={() => setOpen(true)} className="md:hidden w-11 h-11 -mr-2 flex items-center justify-center" aria-label="Menu">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          </nav>
        </div>
      </header>
      {open && (
        <div className="fixed inset-0 z-50 bg-ink text-cream flex flex-col g-in" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="px-5 h-16 flex items-center justify-between">
            <Wordmark tone="light" size={26} />
            <button onClick={() => setOpen(false)} className="w-11 h-11 -mr-2 flex items-center justify-center" aria-label="Close menu">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FAF5EC" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <nav className="flex-1 px-5 font-display font-semibold text-[26px]">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="block py-3.5 border-b border-goldlight/40">
                {n.label}
              </Link>
            ))}
            <Link href="/account" className="block py-3.5 border-b border-goldlight/40">
              Sign in
            </Link>
          </nav>
          <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <Link href="/?new=1" className="flex items-center justify-center w-full h-14 rounded bg-wine text-cream font-semibold text-[17px]">
              Grow my family tree
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
