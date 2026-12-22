import Link from 'next/link';
import { FeedbackLink } from './Beta';

// The Pastworthy wordmark: Fraunces lettering with a little tree growing out of the final "y"
// (first version, after the Pastworthy mark where the tree grew from the "Y").
// tone="light" for dark backgrounds (cream), tone="dark" for cream backgrounds (ink text, wine leaves).
export function Wordmark({ tone = 'light', size = 27, className = '' }: { tone?: 'light' | 'dark'; size?: number; className?: string }) {
  const text = tone === 'light' ? '#FAF5EC' : '#261D2D';
  const leaf = tone === 'light' ? '#FAF5EC' : '#8A2340';
  return (
    <span className={`inline-flex items-end font-display font-semibold leading-none select-none whitespace-nowrap ${className}`} style={{ color: text, fontSize: size, letterSpacing: '-0.02em' }} aria-label="Pastworthy" role="img">
      <span aria-hidden>Pastworth</span>
      <span aria-hidden className="relative inline-block">
        y
        <svg viewBox="0 0 24 16" className="absolute left-1/2 -translate-x-1/2" style={{ width: '0.62em', top: '-0.2em' }} aria-hidden>
          <g fill={leaf}>
            <ellipse cx="12" cy="4.2" rx="2.1" ry="3.6" />
            <ellipse cx="6.6" cy="6.6" rx="1.9" ry="3.3" transform="rotate(-38 6.6 6.6)" />
            <ellipse cx="17.4" cy="6.6" rx="1.9" ry="3.3" transform="rotate(38 17.4 6.6)" />
            <ellipse cx="2.8" cy="11.2" rx="1.6" ry="2.8" transform="rotate(-62 2.8 11.2)" />
            <ellipse cx="21.2" cy="11.2" rx="1.6" ry="2.8" transform="rotate(62 21.2 11.2)" />
          </g>
          <path d="M12 16V8.2M12 12.2 7.4 9M12 12.2 16.6 9M9.4 14.6 4.2 12.4M14.6 14.6l5.2-2.2" stroke={leaf} strokeWidth="1.3" strokeLinecap="round" fill="none" />
        </svg>
      </span>
    </span>
  );
}

export const NAV = [
  { href: '/?stay=1#how', label: 'How it works' },
  { href: '/pricing', label: 'Prices' },
];

/** The dark site footer from the Figma file. */
export function SiteFooter() {
  return (
    <footer className="bg-ink text-cream">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-10 pt-12 pb-8">
        <div className="flex flex-col sm:flex-row sm:justify-between gap-8">
          <div>
            <Link href="/" aria-label="Pastworthy home">
              <Wordmark tone="light" size={26} />
            </Link>
            <p className="text-goldlight mt-3">Family History &amp; Genealogy Storytelling</p>
            <a href="mailto:research@pastworthy.com" className="inline-block mt-4 text-cream underline underline-offset-4 font-medium">
              research@pastworthy.com
            </a>
          </div>
          <nav className="grid grid-cols-2 sm:grid-cols-1 gap-x-8 gap-y-3 text-cream/90">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="hover:text-rose">
                {n.label}
              </Link>
            ))}
            <Link href="/account" className="hover:text-rose">
              Sign in
            </Link>
          </nav>
        </div>
        <div className="mt-10 pt-5 border-t border-lilac/60 flex items-center justify-between text-sm text-goldlight">
          <span>© {new Date().getFullYear()} Pastworthy</span>
          <span className="flex gap-6">
            <Link href="/about" className="hover:text-cream">
              About us
            </Link>
            <FeedbackLink className="hover:text-cream">Give feedback</FeedbackLink>
            <Link href="/privacy" className="hover:text-cream">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-cream">
              Terms
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
