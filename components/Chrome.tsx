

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
