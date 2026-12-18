import Link from 'next/link';

// Header, sub-banner and footer — pixel-matched to the Figma frames.

export function Logo() {
  return (
    <div className="relative px-4 py-1.5 border border-gold/80 text-center select-none">
      <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-charcoal px-1.5 text-goldlight">
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z" />
          <line x1="16" y1="8" x2="2" y2="22" />
          <line x1="17.5" y1="15" x2="9" y2="15" />
        </svg>
      </div>
      <div className="font-display tracking-[0.24em] text-xs sm:text-sm font-semibold text-ivory">
        GET YOUR <span className="text-goldlight">HISTORY</span>
      </div>
      <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-charcoal px-1 text-gold">
        <svg className="w-3 h-3 fill-current" viewBox="0 0 24 24" aria-hidden>
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>
      </div>
    </div>
  );
}

const STEPS = ['1. Family Names', '2. Confirm Match', '3. Story Preview', '4. Full Chronicle'];

export function Header({
  step,
  projectId,
  reached = step,
  unlocked = false,
}: {
  step: 1 | 2 | 3 | 4;
  projectId?: string;
  reached?: number;
  unlocked?: boolean;
}) {
  const hrefs = ['/', projectId ? `/p/${projectId}/confirm` : '', projectId ? `/p/${projectId}` : '', projectId ? `/p/${projectId}/library` : ''];
  return (
    <>
      <header className="sticky top-0 z-40 bg-charcoal text-ivory border-b border-gold/40 shadow-lg">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-3">
            <Logo />
            <span className="hidden md:inline-block font-serif italic text-goldlight/90 text-sm pl-1">
              Guardians of memory across oceans &amp; borders
            </span>
          </Link>
          <nav className="flex items-center gap-1.5 sm:gap-2 text-xs font-medium">
            {STEPS.map((label, i) => {
              const n = i + 1;
              const active = n === step;
              const enabled = !!hrefs[i] && (n <= reached || (n === 4 && unlocked));
              const cls = active
                ? 'px-2.5 py-1 rounded border border-gold bg-gold/20 text-goldlight'
                : 'px-2.5 py-1 rounded border border-white/15 text-ivory/70 hover:text-ivory';
              return (
                <span key={label} className="flex items-center gap-1.5 sm:gap-2">
                  {i > 0 && <span className="text-gold/50">→</span>}
                  {enabled && !active ? (
                    <Link href={hrefs[i]} className={cls}>
                      {label}
                    </Link>
                  ) : (
                    <span className={cls}>{label}</span>
                  )}
                </span>
              );
            })}
          </nav>
        </div>
      </header>
      <Banner unlocked={unlocked} />
    </>
  );
}

export function Banner({ unlocked }: { unlocked: boolean }) {
  return (
    <div className="bg-plum text-ivory border-b border-gold/40">
      <div className="max-w-5xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between text-xs gap-2">
        <div className="flex items-center gap-2">
          <span className="text-goldlight">✦</span>
          <span>
            <strong>Free Family Preview</strong> — Prologue, Chapter I &amp; the first 4 video scenes are free for every family
          </span>
        </div>
        <div className="flex items-center gap-3">
          {unlocked ? (
            <span className="px-2 py-0.5 rounded bg-teal text-white font-semibold">Mode: Full Heirloom Unlocked ✓</span>
          ) : (
            <span className="px-2 py-0.5 rounded bg-white/10 text-goldlight font-medium">Mode: Gated Free Preview</span>
          )}
          <Link href="/" className="underline text-ivory/80 hover:text-goldlight">
            Start a New Family
          </Link>
        </div>
      </div>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="bg-charcoal text-ivory/60 text-xs py-5 border-t border-gold/30 mt-12">
      <div className="max-w-5xl mx-auto px-4 flex flex-wrap items-center justify-between gap-2">
        <span>© {new Date().getFullYear()} GetYourHistory.com • Guardians of memory across oceans &amp; borders</span>
        <span>100% Archival Provenance • Zero Fake AI Ancestors</span>
      </div>
    </footer>
  );
}

/** Renders **bold** and *italic* markup safely (no HTML injection). */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <strong key={i}>{p.slice(2, -2)}</strong>
        ) : p.startsWith('*') && p.endsWith('*') && p.length > 2 ? (
          <em key={i}>{p.slice(1, -1)}</em>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export function PrimaryButton({
  children,
  onClick,
  disabled,
  type = 'button',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="px-6 py-3 rounded bg-plum text-ivory font-display text-sm tracking-wider uppercase font-semibold hover:bg-charcoal border border-gold shadow-md transition disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {children}
    </button>
  );
}
