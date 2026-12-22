import { BETA_FREE } from './free';
// What families can buy. Prices are set here (Stripe Checkout uses them directly — no Stripe price IDs needed).

export type ProductId = 'share' | 'video_preview' | 'people_20' | 'people_100' | 'doc_full' | 'doc_person' | 'video_full' | 'video_person';

export interface Product {
  id: ProductId;
  name: string;
  cents: number;
  /** Per-person products are bought for one person (item = their name). */
  perPerson?: boolean;
  /** Biography research packs: how many more people it adds. */
  people?: number;
}

export const FREE_PEOPLE = 20;
export const PEOPLE_PACK = 250;
export const SMALL_PACK = 20;

export const PRODUCTS: Record<ProductId, Product> = {
  share: { id: 'share', name: 'Share your family history (private link)', cents: 99 },
  video_preview: { id: 'video_preview', name: 'Generate your family film (preview)', cents: 99 },
  people_20: { id: 'people_20', name: `Biography research: ${SMALL_PACK} more people`, cents: 99, people: SMALL_PACK },
  people_100: { id: 'people_100', name: `Biography research: ${PEOPLE_PACK} more people`, cents: 999, people: PEOPLE_PACK },
  doc_full: { id: 'doc_full', name: 'Full family history — document', cents: 499 },
  doc_person: { id: 'doc_person', name: 'Story document for one person', cents: 99, perPerson: true },
  video_full: { id: 'video_full', name: 'Full family history — video', cents: 2499 },
  video_person: { id: 'video_person', name: 'Video about one person', cents: 499, perPerson: true },
};

/** The price we plan to charge. */
export const listPrice = (id: ProductId) => `$${(PRODUCTS[id].cents / 100).toFixed(2)}`;
/** What the family pays today: nothing while we are in beta. */
export const price = (id: ProductId) => (BETA_FREE ? 'Free in beta' : listPrice(id));

/** The key stored in a family's purchases list, e.g. "doc_full" or "video_person:maria esposito". */
export const purchaseKey = (id: ProductId, item?: string) => (PRODUCTS[id].perPerson ? `${id}:${(item || '').toLowerCase().trim()}` : id);

export const owns = (purchases: string[] | undefined, id: ProductId, item?: string) => {
  const p = purchases || [];
  if (p.includes(purchaseKey(id, item))) return true;
  // The full document/video includes every person's.
  if (id === 'doc_person' && p.includes('doc_full')) return true;
  if (id === 'video_person' && p.includes('video_full')) return true;
  // The full history includes sharing it.
  if (id === 'share' && p.includes('doc_full')) return true;
  // Buying the film (or any person's film) means the preview was generated.
  if (id === 'video_preview' && p.some((x) => x.startsWith('video_'))) return true;
  return false;
};
