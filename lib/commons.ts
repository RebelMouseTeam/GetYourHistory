import 'server-only';

// Finds real archival images on Wikimedia Commons (free, no key). We only use
// public-domain / CC-licensed files and keep their source page for credit.

const UA = 'GetYourHistory/1.0 (https://getyourhistory.com; hello@getyourhistory.com)';

export interface CommonsImage {
  url: string; // 1280px thumbnail on upload.wikimedia.org (CORS-enabled, usable in canvas)
  sourceUrl: string;
  credit: string;
  license: string;
}

function strip(html: string | undefined) {
  return (html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

const OK_LICENSE = /public domain|pd|cc0|cc[- ]by/i;

export async function searchCommonsImage(query: string): Promise<CommonsImage | null> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: '6',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|size',
    iiurlwidth: '1280',
    origin: '*',
  });
  try {
    const r = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const pages = Object.values<any>(j?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    for (const p of pages) {
      const ii = p.imageinfo?.[0];
      if (!ii?.thumburl || (ii.width && ii.width < 400)) continue;
      const md = ii.extmetadata || {};
      const license = strip(md.LicenseShortName?.value) || 'See source';
      if (!OK_LICENSE.test(license)) continue;
      const artist = strip(md.Artist?.value).slice(0, 80);
      return {
        url: ii.thumburl,
        sourceUrl: ii.descriptionurl,
        credit: [artist, license, 'Wikimedia Commons'].filter(Boolean).join(' • '),
        license,
      };
    }
  } catch {
    /* network issue: caller falls back to drawn art */
  }
  return null;
}

/** Resolve a Special:FilePath / File: URL into a direct, CORS-safe thumbnail URL. */
export async function resolveCommonsFile(url: string): Promise<string | null> {
  const m = url.match(/(?:Special:FilePath\/|File:)([^?#]+)/);
  if (!m) return url;
  const title = 'File:' + decodeURIComponent(m[1]).replace(/_/g, ' ');
  const params = new URLSearchParams({
    action: 'query', format: 'json', titles: title, prop: 'imageinfo', iiprop: 'url', iiurlwidth: '1280', origin: '*',
  });
  try {
    const r = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(12000),
    });
    const j = await r.json();
    const p: any = Object.values(j?.query?.pages || {})[0];
    return p?.imageinfo?.[0]?.thumburl || null;
  } catch {
    return null;
  }
}
