import Link from 'next/link';
import { Footer, Header } from '@/components/Chrome';

export default function NotFound() {
  return (
    <>
      <Header step={1} />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-charcoal">We couldn&apos;t find that family chronicle.</h1>
        <Link href="/" className="inline-block px-6 py-3 rounded bg-plum text-ivory font-display text-sm tracking-wider uppercase font-semibold border border-gold">
          Start a New Family →
        </Link>
      </main>
      <Footer />
    </>
  );
}
