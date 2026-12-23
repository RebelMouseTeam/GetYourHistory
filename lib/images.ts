import { geminiGenerate } from './gemini';
import { TIERS } from './models';
import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { Media } from './archive';
import { env, hasClaude, hasGemini } from './config';

// Finding pictures. The research model reads text, so it rarely sees image links; pictures are
// found here instead, from two dependable places:
//   1. the pages the research cited (an obituary's own photo, a portrait on a memorial page), and
//   2. Wikimedia Commons, for historical photographs of the towns where the person lived.
// Every link is fetched once to make sure it really is a picture.

const UA = 'Pastworthy/1.0 (family history research; https://www.pastworthy.com)';

export async function isImage(url: string): Promise<boolean> {
  if (!/^https:\/\//.test(url)) return false;
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-2047', 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(6000) });
    const ok = (r.ok || r.status === 206) && /^image\/(jpe?g|png|webp|gif|avif)/i.test(r.headers.get('content-type') || '');
    r.body?.cancel().catch(() => {});
    return ok;
  } catch {
    return false;
  }
}

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x27;/g, "'").replace(/&nbsp;/g, ' ');
const strip = (s: string) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (tag: string, name: string) => new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(1).find(Boolean) || '';
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
// Site furniture, not a picture of anyone.
const JUNK = /(logo|icon|sprite|favicon|placeholder|default[-_]?(image|avatar|share|og)|share[-_]?image|social[-_]?(share|card|image)|og[-_]?image|banner|header|footer|avatar|gravatar|spacer|pixel|blank|badge|button|ads?[-_/]|advert|tracking|\.svg(\?|$)|1x1)/i;

type Found = Media & { score: number };

/** Pictures on a page the research cited: the page's own lead image, and images whose description names the person. */
async function fromPage(url: string, names: string[]): Promise<Found[]> {
  if (!/^https?:\/\//.test(url) || /\.(pdf|docx?|xlsx?)(\?|$)/i.test(url)) return [];
  let html = '';
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(7000) });
    if (!r.ok || !/html/i.test(r.headers.get('content-type') || '')) return [];
    html = (await r.text()).slice(0, 600_000);
  } catch {
    return [];
  }
  const abs = (u: string) => {
    try {
      const x = new URL(decode(u), url);
      return x.protocol === 'http:' ? x.href.replace(/^http:/, 'https:') : x.href;
    } catch {
      return '';
    }
  };
  const title = strip(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '').slice(0, 90);
  const surnames = names.map((n) => n.replace(/\(.*?\)|,.*$/g, '').trim().split(/\s+/).pop()!.toLowerCase()).filter((s) => s && s.length > 2);
  const firsts = names.map((n) => n.trim().split(/\s+/)[0].toLowerCase()).filter((s) => s.length > 2);
  const mentions = (t: string) => {
    const l = t.toLowerCase();
    return surnames.some((s) => l.includes(s)) && firsts.some((f) => l.includes(f));
  };
  const out: Found[] = [];
  const add = (src: string, alt: string, score: number) => {
    const u = abs(src);
    if (!u || JUNK.test(u) || out.some((m) => m.url === u)) return;
    const about = mentions(alt) || mentions(title);
    out.push({ url: u, kind: about ? 'portrait' : 'record', caption: `${alt && alt.length > 3 ? alt.slice(0, 90) : title || 'Picture'} · from ${host(url)}`.slice(0, 140), page: url, score: score + (mentions(alt) ? 4 : 0) + (mentions(title) ? 2 : 0) });
  };
  // The page's lead picture (what it shows when shared).
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = (attr(m[0], 'property') || attr(m[0], 'name')).toLowerCase();
    if (key === 'og:image' || key === 'og:image:secure_url' || key === 'twitter:image' || key === 'twitter:image:src') add(attr(m[0], 'content'), '', 3);
  }
  // Pictures in the page whose description names the person.
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const alt = strip(attr(m[0], 'alt') || attr(m[0], 'title'));
    const src = attr(m[0], 'data-src') || attr(m[0], 'data-lazy-src') || attr(m[0], 'src');
    const w = Number(attr(m[0], 'width')) || 0;
    if (!src || src.startsWith('data:') || (w && w < 120) || !mentions(alt)) continue;
    add(src, alt, 5);
    if (out.length > 8) break;
  }
  return out.filter((m) => m.score >= 5 || mentions(title)); // a lead image only counts when the page is about them
}

/** Historical photographs of a place from Wikimedia Commons, nearest the person's lifetime first. */
async function fromCommons(place: string, year?: number): Promise<Found[]> {
  const town = place.split(',').slice(0, 2).join(',').trim();
  if (town.length < 3) return [];
  const search = async (q: string): Promise<Found[]> => {
    const u = new URL('https://commons.wikimedia.org/w/api.php');
    u.search = new URLSearchParams({ action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '12', prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '1200', iiextmetadatafilter: 'ImageDescription|DateTimeOriginal|LicenseShortName' }).toString();
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(7000) });
      if (!r.ok) return [];
      const pages = Object.values(((await r.json()) as any)?.query?.pages || {}) as any[];
      return pages
        .map((p) => {
          const ii = p?.imageinfo?.[0];
          if (!ii || !/^image\/(jpeg|png)/.test(ii.mime || '') || (ii.width || 0) < 500) return null;
          const name = String(p.title || '').replace(/^File:/, '').replace(/\.[a-z]{3,4}$/i, '').replace(/[_]+/g, ' ');
          const desc = strip(String(ii.extmetadata?.ImageDescription?.value || '')).slice(0, 80);
          const when = /\b(1[6-9]\d\d|20[0-2]\d)\b/.exec(String(ii.extmetadata?.DateTimeOriginal?.value || '') + ' ' + name)?.[1];
          if (/\b(map|logo|flag|seal|coat of arms|locator|svg)\b/i.test(name)) return null;
          const y = when ? Number(when) : 0;
          // Old photographs first; then those nearest the person's own years.
          const score = (y && y < 1960 ? 3 : 0) + (y && year ? Math.max(0, 3 - Math.abs(y - year) / 20) : 0) + (typeof p.index === 'number' ? Math.max(0, 2 - p.index / 6) : 0);
          return { url: String(ii.thumburl || ii.url), kind: 'place', caption: `${(desc.length > 12 ? desc : name).slice(0, 90)}${when && !(desc.length > 12 ? desc : name).includes(when) ? `, ${when}` : ''} · Wikimedia Commons`.slice(0, 140), page: String(ii.descriptionurl || ''), score } as Found;
        })
        .filter((x): x is Found => !!x);
    } catch {
      return [];
    }
  };
  const decade = year ? `${Math.floor(year / 10) * 10}s` : '';
  let found = decade ? await search(`${town} ${decade}`) : [];
  if (found.length < 2) found = [...found, ...(await search(`${town} historic`))];
  if (found.length < 2) found = [...found, ...(await search(town))];
  return found.sort((a, b) => b.score - a.score);
}

/** Openly licensed pictures from Wikimedia Commons for a search (an actor, a public figure, artwork of a character),
 *  each with its maker and licence, so it can be credited. `must` are words the file's name or description must hold. */
export async function commonsPictures(query: string, must: string[], o: { kind: string; caption: (title: string, year?: string) => string; limit?: number }): Promise<Media[]> {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  u.search = new URLSearchParams({ action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '15', prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '1000' }).toString();
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return [];
    const pages = (Object.values(((await r.json()) as any)?.query?.pages || {}) as any[]).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
    const out: Media[] = [];
    for (const p of pages) {
      const ii = p?.imageinfo?.[0];
      if (!ii || !/^image\/(jpeg|png)/.test(ii.mime || '') || (ii.width || 0) < 400) continue;
      const title = String(p.title || '').replace(/^File:/, '').replace(/\.[a-z]{3,4}$/i, '').replace(/_+/g, ' ');
      const meta = ii.extmetadata || {};
      const hay = `${title} ${strip(String(meta.ImageDescription?.value || ''))} ${strip(String(meta.ObjectName?.value || ''))}`.toLowerCase();
      if (!must.every((w) => hay.includes(w.toLowerCase()))) continue;
      if (/\b(logo|signature|autograph|flag|coat of arms|map|icon|svg)\b/i.test(title)) continue;
      const author = strip(String(meta.Artist?.value || '')).replace(/^(by|photo(graph)? by)\s+/i, '').slice(0, 60);
      const licence = strip(String(meta.LicenseShortName?.value || '')).slice(0, 30);
      const year = /\b(1[89]\d\d|20[0-2]\d)\b/.exec(String(meta.DateTimeOriginal?.value || '') + ' ' + title)?.[1];
      const credit = [author && `by ${author}`, licence, 'Wikimedia Commons'].filter(Boolean).join(', ');
      out.push({ url: String(ii.thumburl || ii.url), kind: o.kind, caption: `${o.caption(title, year)} (${credit})`.slice(0, 220), page: String(ii.descriptionurl || ''), credit, seen: true });
      if (out.length >= (o.limit || 2)) break;
    }
    const ok = await Promise.all(out.map((m) => isImage(m.url)));
    return out.filter((_, i) => ok[i]);
  } catch {
    return [];
  }
}

/** The lead picture of a wiki article (Wikipedia, Fandom and other MediaWiki sites), asked for through the wiki's own
 *  interface rather than by reading the page, which these sites often refuse. Only articles titled for this person. */
export async function wikiPictures(pages: string[], name: string, wikis: string[] = []): Promise<Media[]> {
  // Besides the articles the research cited, ask Wikipedia and the story's own wikis for an article under this name.
  const title = name.replace(/\s+/g, '_');
  pages = [...pages, `https://en.wikipedia.org/wiki/${title}`, ...wikis.slice(0, 2).map((h) => `https://${h}/wiki/${title}`)];
  const words = name.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  const want = [words[0], words[words.length - 1]].filter(Boolean);
  const seen = new Set<string>();
  const targets = pages
    .map((u) => {
      try {
        const x = new URL(u);
        const m = /^\/wiki\/([^?#]+)/.exec(x.pathname);
        const h = x.hostname.replace(/^(www|m)\./, '').replace(/^([a-z-]+)\.m\.wikipedia/, '$1.wikipedia');
        if (!m || !/(^|\.)(wikipedia\.org|fandom\.com)$/.test(h) || /sandbox/.test(h)) return null;
        const title = decodeURIComponent(m[1]).split('/')[0];
        const t = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
        if (!want.every((w) => t.split(' ').includes(w)) || seen.has(h + title)) return null;
        seen.add(h + title);
        return { h, title, api: `https://${h}${h.endsWith('wikipedia.org') ? '/w' : ''}/api.php` };
      } catch {
        return null;
      }
    })
    .filter((x): x is { h: string; title: string; api: string } => !!x)
.slice(0, 6);
  const got = await Promise.all(
    targets.map(async ({ h, title, api }) => {
      const u = new URL(api);
      u.search = new URLSearchParams({ action: 'query', format: 'json', origin: '*', redirects: '1', prop: 'pageimages', piprop: 'original|thumbnail', pithumbsize: '1000', pilicense: 'any', titles: title }).toString();
      try {
        const r = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(7000) });
        if (!r.ok) return null;
        const pg = (Object.values(((await r.json()) as any)?.query?.pages || {}) as any[])[0];
        const url = String(pg?.thumbnail?.source || pg?.original?.source || '');
        if (!/^https:\/\//.test(url) || /\.svg/i.test(url) || /placeholder|no[_-]?image|wiki-wordmark|site-logo/i.test(url)) return null;
        const credit = `from ${h}; rights belong to its owner`;
        return { url, kind: 'lifestyle', caption: `${title.replace(/_/g, ' ')} (${credit})`, page: `https://${h}/wiki/${encodeURIComponent(title)}`, credit, seen: true } as Media;
      } catch {
        return null;
      }
    }),
  );
  const list = got.filter((m): m is Media => !!m).filter((m, i, l) => l.findIndex((x) => x.url === m.url) === i);
  const ok = await Promise.all(list.map((m) => isImage(m.url)));
  return list.filter((_, i) => ok[i]);
}

/** Pictures shown on pages about a fictional character (its wiki page, an artist's page): offered for the family to
 *  approve, always with where it came from. These belong to their owners; the credit says so. */
export async function pagePictures(pages: string[], names: string[]): Promise<Media[]> {
  const found = (await Promise.all([...new Set(pages.filter((u) => /^https?:\/\//.test(u)))].slice(0, 6).map((u) => fromPage(u, names)))).flat().sort((a, b) => b.score - a.score);
  const uniq = found.filter((m, i) => found.findIndex((x) => x.url === m.url) === i).slice(0, 5);
  const ok = await Promise.all(uniq.map((m) => isImage(m.url)));
  return uniq.filter((_, i) => ok[i]).map(({ score: _s, ...m }) => {
    const from = host(m.page || m.url);
    const credit = `from ${from}; rights belong to its owner`;
    return { ...(m as Media), kind: 'lifestyle', caption: `${(m.caption || names[0]).replace(/\s*\(.*$/, '').slice(0, 110)} (${credit})`, credit, seen: true };
  });
}

/** Looks at a picture and says what kind of picture it is, so we only ask "is this them?" about a photo of one
 *  person. It describes what is visible (how many people, a building, a document); it never says who anyone is. */
export async function lookAt(url: string): Promise<{ shows: 'one' | 'group' | 'place' | 'document' | 'object' | 'graphic'; says: string } | null> {
  if (!hasClaude()) return null;
  try {
    const client = new Anthropic({ apiKey: env.anthropicKey });
    const msg = await client.messages.create({
      model: process.env.MODEL_CHEAP || 'claude-haiku-5-5',
      max_tokens: 120,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'url', url } } as any,
            { type: 'text', text: 'What kind of picture is this? Reply with ONLY JSON: {"shows": "one" | "group" | "place" | "document" | "object" | "graphic", "says": "at most 12 words describing what is visible"}.\n"one" = a photograph or painted portrait of exactly one person (a headshot, or one person standing or sitting). "group" = two or more people. "place" = a building, street or landscape with no person as the subject. "document" = a certificate, newspaper page, letter, record or gravestone. "object" = a thing. "graphic" = a logo, icon, advertisement, chart, map, placeholder or website artwork.\nDescribe only what you can see (for example "a soldier in uniform standing in a field, black and white"). Do not name or guess who anyone is.' },
          ],
        },
      ],
    });
    const out = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    const j = JSON.parse(/\{[\s\S]*\}/.exec(out)?.[0] || '{}');
    const shows = ['one', 'group', 'place', 'document', 'object', 'graphic'].includes(j.shows) ? j.shows : null;
    return shows ? { shows, says: String(j.says || '').replace(/\s+/g, ' ').trim().slice(0, 90) } : null;
  } catch (e) {
    console.error('lookAt failed', url.slice(0, 80), (e as Error)?.message);
    return null;
  }
}

/** Sorts a found picture by what it actually shows. Returns null for site artwork (not worth showing). */
export async function sortPicture(m: Media): Promise<Media | null> {
  const saw = await lookAt(m.url);
  if (!saw) return { ...m, seen: true }; // couldn't look: leave it as it was, and don't try again on every visit
  if (saw.shows === 'graphic') return null;
  const from = / · from [^·]+$/.exec(m.caption || '')?.[0] || (m.page ? ` · from ${host(m.page)}` : '');
  const kind = saw.shows === 'one' ? 'portrait' : saw.shows === 'group' ? 'event' : saw.shows === 'place' ? 'place' : saw.shows === 'document' ? 'record' : 'lifestyle';
  const says = saw.says ? saw.says[0].toUpperCase() + saw.says.slice(1) : '';
  return { ...m, kind: m.kind === 'portrait' || saw.shows !== 'one' ? kind : m.kind, caption: `${says || (m.caption || '').replace(/ · from [^·]+$/, '')}${from}`.slice(0, 140), seen: true };
}

export interface ImageHunt {
  names: string[]; // the person's name and any other names they are known by
  year?: number; // a year in their life (to choose period photographs)
  places?: (string | undefined | null)[]; // where they were born, lived, died
  sources?: string[]; // pages the research cited
  have?: Media[]; // pictures already found
  more?: boolean; // the family asked for more: look at more places and keep more of what is found
}

/** Looks for pictures of a person and of the places they lived. Returns only links that really are pictures. */
export async function findImages(h: ImageHunt): Promise<Media[]> {
  const pages = [...new Set((h.sources || []).filter((s) => /^https?:\/\//.test(s)))].slice(0, 8);
  const places = [...new Set((h.places || []).map((p) => (p || '').trim()).filter((p) => p.length > 2))].slice(0, h.more ? 5 : 2);
  const [fromPages, fromPlaces] = await Promise.all([
    Promise.all(pages.map((u) => fromPage(u, h.names))).then((x) => x.flat()),
    Promise.all(places.map((p) => fromCommons(p, h.year))),
  ]);
  // The same site picture on several pages is the site's own image, not the person's.
  const seen = new Map<string, number>();
  for (const m of fromPages) seen.set(m.url, (seen.get(m.url) || 0) + 1);
  const people = fromPages.filter((m) => (seen.get(m.url) || 0) === 1 || m.score >= 7).sort((a, b) => b.score - a.score);
  const uniq = (list: Found[]) => list.filter((m, i) => list.findIndex((x) => x.url === m.url) === i);
  const picks = uniq([...uniq(people).slice(0, 4), ...fromPlaces.flatMap((l) => uniq(l).slice(0, h.more ? 2 : places.length > 1 ? 2 : 3))]).filter((m) => !(h.have || []).some((x) => x.url === m.url));
  const ok = await Promise.all(picks.map((m) => isImage(m.url)));
  const real = picks.filter((_, i) => ok[i]).map(({ score: _s, ...m }) => m as Media);
  // Pictures from web pages are looked at, so "is this them?" is only asked about a photo of one person,
  // a group or a building is offered for the story instead, and logos are dropped.
  const sorted = await Promise.all(real.map((m) => (m.kind === 'place' && /wikimedia/i.test(m.caption || '') ? Promise.resolve<Media | null>(m) : sortPicture(m))));
  return sorted.filter((m): m is Media => !!m);
}

/** A year in someone's life, from text like "1919–2021" or "born 1948". */
export const yearIn = (years?: string | null) => {
  const ys = (years || '').match(/\b(1[5-9]\d\d|20\d\d)\b/g)?.map(Number) || [];
  return ys.length ? ys[0] + 25 : undefined; // early adulthood: the years most family photographs come from
};

/** The story wikis (Fandom) that a family's sources point to, most used first. */
export function storyWikis(sources: string[]): string[] {
  const n = new Map<string, number>();
  for (const u of sources) {
    const h = /^https?:\/\/([a-z0-9-]+\.fandom\.com)\//.exec(u)?.[1];
    if (h && !/sandbox|neoencyclopedia|villains|heroes/.test(h)) n.set(h, (n.get(h) || 0) + 1);
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([h]) => h);
}

/** Openly licensed pictures from Openverse (a search across Creative Commons libraries: Flickr, museums, Wikimedia
 *  and others), limited to ones that may be reused commercially, each with its maker and licence for the credit. */
export async function openversePictures(query: string, must: string[], o: { kind: string; caption: (title: string) => string; limit?: number }): Promise<Media[]> {
  const u = new URL('https://api.openverse.org/v1/images/');
  u.search = new URLSearchParams({ q: query, license_type: 'commercial', page_size: '12', mature: 'false' }).toString();
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return [];
    const out: Media[] = [];
    for (const x of (((await r.json()) as any)?.results || []) as any[]) {
      const url = String(x?.url || '');
      const title = strip(String(x?.title || '')).slice(0, 80);
      const hay = `${title} ${(Array.isArray(x?.tags) ? x.tags.map((t: any) => t?.name).join(' ') : '')}`.toLowerCase();
      if (!/^https:\/\//.test(url) || /\.svg(\?|$)/i.test(url) || (x?.width && x.width < 400)) continue;
      if (!must.every((w) => hay.includes(w.toLowerCase()))) continue;
      const licence = `CC ${String(x?.license || '').toUpperCase()}${x?.license_version ? ` ${x.license_version}` : ''}`.trim();
      const credit = [x?.creator && `by ${strip(String(x.creator)).slice(0, 50)}`, licence, x?.source ? `via ${x.source}` : 'via Openverse'].filter(Boolean).join(', ');
      out.push({ url, kind: o.kind, caption: `${o.caption(title)} (${credit})`.slice(0, 220), page: String(x?.foreign_landing_url || ''), credit, seen: true });
      if (out.length >= (o.limit || 2)) break;
    }
    const ok = await Promise.all(out.map((m) => isImage(m.url)));
    return out.filter((_, i) => ok[i]);
  } catch {
    return [];
  }
}

/** Uses Google (through the Gemini key the site already has) to find the best web pages showing this person or
 *  character, then reads the pictures from those pages. Google finds pages; it is never asked for image links,
 *  which models tend to make up. Each call is paid, so it is only used when the free sources found too little. */
export async function googlePictures(name: string, context: string, names: string[]): Promise<Media[]> {
  if (!hasGemini()) return [];
  try {
    const { text } = await geminiGenerate({
      model: TIERS.gemini_search.model,
      search: true,
      system: 'You find web pages. Reply with ONLY a JSON array of up to 6 page URLs (strings), best first. Only URLs you actually found in search results; never invent one.',
      contents: [{ role: 'user', parts: [{ text: `Find web pages that show a good picture of ${name}${context ? ` (${context})` : ''}: an official page, an encyclopedia or wiki article about them, a museum or archive page, or the page where an artist or photographer published the picture. Not shops, not social media feeds, not image search pages.` }] }],
      maxTokens: 600,
    });
    const urls = [...new Set((text.match(/https?:\/\/[^\s"'<>\]\)]+/g) || []).map((x) => x.replace(/[.,;]+$/, '')))].filter((x) => !/google\.|gstatic|vertexaisearch|pinterest|facebook|instagram|x\.com|twitter|tiktok|amazon|ebay|etsy/i.test(x)).slice(0, 6);
    if (!urls.length) return [];
    const [wiki, pages] = await Promise.all([wikiPictures(urls, name), pagePictures(urls, names)]);
    return [...wiki, ...pages].filter((m, i, l) => l.findIndex((x) => x.url === m.url) === i).slice(0, 4);
  } catch (e) {
    console.error('googlePictures failed', e);
    return [];
  }
}

/** Every picture source for a character from a story, cheapest first: their wiki articles, the pages the research
 *  cited, openly licensed artwork (Wikimedia Commons, Openverse), and Google only if those found fewer than two. */
export async function storyPictures(name: string, names: string[], pages: string[], wikis: string[], work: string): Promise<Media[]> {
  const words = name.split(/\s+/).filter((w, i, l) => i === 0 || i === l.length - 1);
  const q = `${name} ${work}`.trim();
  const free = (
    await Promise.all([
      wikiPictures(pages, name, wikis),
      pagePictures(pages, names),
      commonsPictures(q, words, { kind: 'lifestyle', limit: 2, caption: (t) => `${name}: ${t.slice(0, 70)}` }),
      openversePictures(q, words, { kind: 'lifestyle', limit: 2, caption: (t) => `${name}: ${t.slice(0, 70)}` }),
    ]).catch(() => [[], [], [], []] as Media[][])
  ).flat();
  const uniq = (l: Media[]) => l.filter((m, i) => l.findIndex((x) => x.url === m.url) === i);
  let all = uniq(free);
  if (all.length < 2) all = uniq([...all, ...(await googlePictures(name, work ? `a character in ${work}` : 'a fictional character', names))]);
  return all.slice(0, 6);
}
