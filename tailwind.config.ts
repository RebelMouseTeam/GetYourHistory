import type { Config } from 'tailwindcss';
// Design tokens from the GetYourHistory Figma file (Dec 2026). The older names (charcoal, plum, gold…) are
// kept and pointed at the new palette so every screen picks up the new look.
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        charcoal: '#261D2D', // bg-surface-accent (deep aubergine)
        plum: '#33263C', // bg-accent-secondary-hover
        gold: '#A8957D', // warm taupe (borders at low opacity read as the #D1C4B2 divider)
        goldlight: '#D1C4B2', // text-color-inverse-muted
        ivory: '#FAF5EC', // bg-surface-base
        parchment: '#EFE6D6', // bg-surface-raised
        crimson: '#B42318', // errors
        teal: '#8A2340', // primary actions → wine
        wine: '#8A2340', // accent-primary
        winehover: '#6B1A32',
        rose: '#C4526B', // accent on dark
        ink: '#261D2D',
        muted: '#54445E', // text-color-secondary
        line: '#D1C4B2', // border-divider-default
        lilac: '#7E6596', // border-divider-strong
        cream: '#FAF5EC',
        raised: '#EFE6D6',
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        serif: ['Fraunces', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
} satisfies Config;
