import type { Sku } from './types';

export const TIERS: Record<Sku, { name: string; price: number; label: string }> = {
  DOC: { name: 'Heirloom Chronicle (.DOCX + PDF)', price: 39, label: 'Illustrated Document' },
  BUNDLE: { name: 'Complete Heirloom Document + Archival Video Bundle', price: 59, label: 'Complete Chronicle + Video Bundle' },
  VIDEO: { name: 'Archival Story Video (16:9 + 9:16)', price: 29, label: 'Archival Story Video Only' },
};

export const isSku = (s: unknown): s is Sku => s === 'DOC' || s === 'BUNDLE' || s === 'VIDEO';
