import type { Config } from 'tailwindcss';
// Tokens copied 1:1 from GetYourHistory_Team_Prototype.html (the source of the Figma file)
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        charcoal: '#141115',
        plum: '#2B1E38',
        gold: '#A67C37',
        goldlight: '#D4B06A',
        ivory: '#FAF7F2',
        parchment: '#F3EDE2',
        crimson: '#8B2635',
        teal: '#1D5B63',
      },
      fontFamily: {
        display: ['Cinzel', 'Georgia', 'serif'],
        serif: ['Cormorant Garamond', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
} satisfies Config;
