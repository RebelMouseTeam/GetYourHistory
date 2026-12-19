import { signImg } from '@/lib/protect';

// Photo proxy for shared histories: signed links only, and only shown on our own pages.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  let url = '';
  try {
    url = Buffer.from(q.get('u') || '', 'base64url').toString();
  } catch {}
  if (!/^https:\/\//.test(url) || q.get('s') !== signImg(url)) return new Response('Not found', { status: 404 });
  // Pictures requested from another site (or a saved copy of the page) are refused.
  const ref = req.headers.get('referer');
  const host = req.headers.get('host');
  if (ref && host && new URL(ref).host !== host) return new Response('Forbidden', { status: 403 });
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GetYourHistory/1.0)', Accept: 'image/*' }, redirect: 'follow' }).catch(() => null);
  const type = r?.headers.get('content-type') || '';
  if (!r || !r.ok || !type.startsWith('image/')) return new Response('Not found', { status: 404 });
  return new Response(r.body, {
    headers: {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=86400, s-maxage=604800',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
