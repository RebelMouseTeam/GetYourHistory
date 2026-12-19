import 'server-only';
import crypto from 'crypto';
import { env } from './config';

// Shared histories load their photos through our own server: links are signed, and the images
// only display on our pages (a saved copy of the page opened elsewhere shows no pictures).

const KEY = () => env.supabaseKey || env.anthropicKey || 'gyh-local-dev';
export const signImg = (url: string) => crypto.createHmac('sha256', KEY()).update(url).digest('base64url').slice(0, 22);
export const imgProxy = (url: string) => `/api/img?u=${Buffer.from(url).toString('base64url')}&s=${signImg(url)}`;

/** Rewrites every photo in a page to go through the proxy. */
export function protectImages(html: string) {
  return html
    .replace(/\sreferrerpolicy="no-referrer"/g, '')
    .replace(/(<img\b[^>]*?\ssrc=")(https:\/\/[^"]+)"/g, (_m, pre: string, url: string) => `${pre}${imgProxy(url.replace(/&amp;/g, '&'))}"`);
}
