// What families can buy. Prices are set here (Stripe Checkout uses them directly — no Stripe price IDs needed).

export type ProductId = 'people_100' | 'doc_full' | 'doc_person' | 'video_full' | 'video_person';

export interface Product {
  id: ProductId;
  name: string;
  cents: number;
  /** Per-person products are bought for one person (item = their name). */
  perPerson?: boolean;
}

export const FREE_PEOPLE = 20;
export const PEOPLE_PACK = 250;

export const PRODUCTS: Record<ProductId, Product> = {
  people_100: { id: 'people_100', name: `Find ${PEOPLE_PACK} more people`, cents: 999 },
  doc_full: { id: 'doc_full', name: 'Full family history — document', cents: 499 },
  doc_person: { id: 'doc_person', name: 'Story document for one person', cents: 99, perPerson: true },
  video_full: { id: 'video_full', name: 'Full family history — video', cents: 2499 },
  video_person: { id: 'video_person', name: 'Video about one person', cents: 499, perPerson: true },
};

export const price = (id: ProductId) => `$${(PRODUCTS[id].cents / 100).toFixed(2)}`;

/** The key stored in a family's purchases list, e.g. "doc_full" or "video_person:maria esposito". */
export const purchaseKey = (id: ProductId, item?: string) => (PRODUCTS[id].perPerson ? `${id}:${(item || '').toLowerCase().trim()}` : id);

export const owns = (purchases: string[] | undefined, id: ProductId, item?: string) => {
  const p = purchases || [];
  if (p.includes(purchaseKey(id, item))) return true;
  // The full document/video includes every person's.
  if (id === 'doc_person' && p.includes('doc_full')) return true;
  if (id === 'video_person' && p.includes('video_full')) return true;
  return false;
};
