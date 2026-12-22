import type { Metadata } from 'next';
import { SiteFooter } from '@/components/Brand';
import { Prices, Questions } from '@/components/Landing';
import SiteHeader from '@/components/SiteHeader';
import { FREE_PEOPLE, PEOPLE_PACK, listPrice } from '@/lib/products';

export const metadata: Metadata = {
  title: 'Pricing — Pastworthy',
  description: `Biography research: ${FREE_PEOPLE} people free, ${PEOPLE_PACK} more for ${listPrice('people_100')}. Family films and documents to share.`,
};

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 w-full pt-10 sm:pt-16 bg-cream">
        <Prices cta="/?new=1" />
      </main>
      <Questions />
      <SiteFooter />
    </>
  );
}
