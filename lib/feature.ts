// The family history as a long-form, magazine-style feature: one self-contained HTML page.
// Deep past first (oldest photos and lives open the story), the most interesting lives get the big
// full-screen treatment, the living and recent relatives close it in a compact "family today" section.
// Scroll effects: fade-in reveals, full-bleed pinned photos the text scrolls over, slow zooms,
// a reading-progress bar. All motion turns off for reduced-motion and for print (Save as PDF).

import { marked } from 'marked';
import type { Profile } from './blocks';
import type { Person } from './types';

type Media = NonNullable<Profile['media']>[number];

interface Chapter {
  p: Profile;
  born?: number;
  died?: number;
  gen: number;
  relation?: string;
  story?: string; // written story (Markdown) if the stories have been written
  images: Media[];
  portrait?: Media;
  places: { name: string; url: string }[];
  timeline: { year: string; text: string }[];
  body: string; // story Markdown without its pictures, Timeline and Places
  score: number;
}

const esc = (t = '') => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fold = (s = '') => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
const year = (s = '', which: 0 | 1 = 0) => {
  const ys = s.match(/\d{4}/g);
  return ys && ys[which] ? Number(ys[which]) : undefined;
};
const okUrl = (u?: string) => !!u && /^https:\/\//.test(u);

/** Pull the pictures, Timeline and Places out of a written story, leaving the prose. */
function splitStory(md: string) {
  const images: Media[] = [];
  const U = String.raw`((?:[^()\s]|\([^()\s]*\))+)`;
  const IMG = new RegExp(String.raw`\[!\[([^\]]*)\]\(` + U + String.raw`\)\]\(` + U + String.raw`\)|!\[([^\]]*)\]\(` + U + String.raw`\)`, 'g');
  let body = md.replace(IMG, (_m, c1, u1, page, c2, u2) => {
    const url = u1 || u2;
    if (okUrl(url)) images.push({ url, caption: c1 || c2 || '', page: page || url, kind: 'photo' });
    return '';
  });
  const section = (name: string) => {
    const re = new RegExp(`(?:^|\\n)\\s*(?:\\*\\*|#{1,4}\\s*)${name}(?:\\*\\*)?\\s*:?\\s*\\n([\\s\\S]*?)(?=\\n\\s*(?:\\*\\*|#{1,4}\\s)[A-Z][^\\n]*\\n|$)`, 'i');
    const m = body.match(re);
    if (!m) return '';
    body = body.replace(m[0], '\n');
    return m[1];
  };
  const tl = section('Timeline');
  const pl = section('Places');
  const timeline = tl
    .split('\n')
    .map((l) => l.replace(/^\s*[-*]\s*/, '').replace(/\*\*/g, '').trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^((?:abt\.?|about|c\.|circa|ca\.|before|after|by|[A-Z][a-z]{2,8}\.?(?:\s+\d{1,2},?)?)?\s*\d{4}(?:s|\s*[–-]\s*\d{2,4})?)\s*[—–:-]+\s*(.*)$/);
      return m ? { year: m[1].trim(), text: m[2] } : { year: '', text: l };
    });
  const places = [...pl.matchAll(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g)].map((m) => ({ name: m[1], url: m[2] }));
  body = body.replace(/\n{3,}/g, '\n\n').trim();
  return { images, timeline, places, body };
}

/** "Born in Dayton, Ohio; lived in Kettering." → ["Dayton, Ohio", "Kettering"] */
function placesFromText(t = '') {
  const out: string[] = [];
  for (const m of t.matchAll(/\b(?:born|died|lived|settled|moved to|emigrated to|married) in ([A-Z][^;.()]{2,60})/g)) out.push(m[1].trim());
  return [...new Set(out)].slice(0, 4).map((name) => ({ name, url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}` }));
}

const REL = /\b(great[- ]?)*(grand(?:son|daughter|father|mother|child(?:ren)?)|son|daughter|wife|husband|widow|father|mother|brother|sister|nephew|niece|cousin|descendant|uncle|aunt|child(?:ren)?)(?:-in-law)?\b/i;

/** Is this picture of the person themselves? A caption that names a relationship ("grandson of…", "his wife…")
 *  or someone else by name means it shows a relative — then we say so, rather than pass it off as them. */
function whoIsPictured(m: Media, name: string): 'self' | 'other' | 'thing' {
  const cap = m.caption || '';
  const first = fold(name.split(/\s+/)[0]);
  // Only pictures of people can be mistaken for them: places, records, maps and graves are just what they are.
  if (['map', 'place', 'record', 'newspaper', 'grave', 'ship', 'diagram'].includes(m.kind)) return 'thing';
  if (/\b(church|chapel|cathedral|parish|hall|estate|house|home|street|map|town|city|village|cemetery|grave|tomb|ship|plaque|altar|mill|ranch|hacienda|building|view|register|record|certificate|census|document|letter|newspaper|engraving of|interior|exterior|nave)\b/i.test(cap) && !/\b(portrait|photo(graph)? of [A-Z]|in uniform)\b/i.test(cap)) return 'thing';
  const capWords = cap.split(/[\s,()]+/).map(fold);
  const named = capWords.includes(first);
  if (REL.test(cap)) {
    // "Thomas Woodhouse with his wife" is still him; "Leslie Woodhouse, grandson of Thomas" is not.
    const before = cap.split(REL)[0];
    return named && before.split(/[\s,]+/).map(fold).includes(first) && !/\bof\s*$/i.test(before.trim()) ? 'self' : 'other';
  }
  if (m.kind === 'portrait') {
    // A portrait caption that leads with another person's name (two capitalised words) is someone else.
    const lead = cap.match(/^(?:(?:Lieutenant|Captain|General|Colonel|Major|Dr\.?|Don|Doña|Sir|Lady|Mrs?\.?)\s+)?([A-ZÁÉÍÓÚÑ][\wáéíóúñü'-]+)\s+[A-ZÁÉÍÓÚÑ]/);
    if (lead && fold(lead[1]) !== first && !named) return 'other';
    return 'self';
  }
  return 'thing';
}

/** Caption for a picture of someone else: what it shows, and that it isn't them. The relationship is
 *  only named when the caption itself ties it to this person ("grandson of Thomas…", "María's niece"). */
function relativeNote(m: Media, name: string, missing: boolean) {
  const first = name.split(/\s+/)[0];
  const names = name.split(/\s+/).map(fold).filter((w) => w.length > 2);
  const cap = (m.caption || '').replace(/\.\s*$/, '');
  const relRe = new RegExp(`(${REL.source.replace(/^\\b|\\b$/g, '')})\\s+of\\s+([^,.;]+)`, 'i');
  const of = cap.match(relRe);
  const poss = cap.match(new RegExp(`${first}['’]s\\s+(${REL.source.replace(/^\\b|\\b$/g, '')})`, 'i'));
  const mine = cap.match(new RegExp(`\\b(?:his|her|their)\\s+(${REL.source.replace(/^\\b|\\b$/g, '')})`, 'i'));
  const rel = of && of[of.length - 1].split(/\s+/).map(fold).some((w) => names.includes(w)) ? of[1] : poss ? poss[1] : mine ? mine[1] : '';
  const who = rel ? `Pictured is ${first}’s ${rel.toLowerCase()}` : `This photograph is not of ${first}`;
  return `${cap ? cap + '. ' : ''}${who}${missing ? ` — no photograph of ${first} has been found yet` : ''}.`;
}

function buildChapters(profiles: Profile[], people: Person[], written: Map<string, string>): Chapter[] {
  const tree = new Map(people.map((p) => [fold(p.name), p]));
  // A picture used for more than one person can't be right for all of them.
  const uses = new Map<string, number>();
  for (const p of profiles) for (const m of p.media || []) uses.set(m.url, (uses.get(m.url) || 0) + 1);
  return profiles.map((p) => {
    const t = tree.get(fold(p.name));
    const md = written.get(fold(p.name));
    const s = md ? splitStory(md) : { images: [], timeline: [], places: [], body: '' };
    const all = [...(p.media || []), ...s.images].filter((m) => okUrl(m.url) && (uses.get(m.url) || 0) <= 1);
    const seen = new Set<string>();
    const uniq = all.filter((m) => !seen.has(m.url) && seen.add(m.url));
    const whos = uniq.map((m) => whoIsPictured(m, p.name));
    let missing = !uniq.some((m, k) => whos[k] === 'self' && m.kind === 'portrait'); // say it once, only if there's no photo of them
    const images = uniq
      .map((m, k) => {
        const who = whos[k];
        const note = () => {
          const n = relativeNote(m, p.name, missing);
          missing = false;
          return n;
        };
        // Never pass a relative off as them: re-label it and say who it really is.
        return who === 'other' ? { ...m, kind: m.kind === 'portrait' ? 'lifestyle' : m.kind, caption: note(), relative: true } : who === 'self' && m.kind !== 'portrait' && /portrait|photo/i.test(m.caption || '') ? { ...m, kind: 'portrait' } : m;
      });
    const own = images.find((m) => m.kind === 'portrait' && !(m as { relative?: boolean }).relative);
    const portrait = own || images.find((m) => !(m as { relative?: boolean }).relative) || images[0];
    const born = year(p.years) ?? year(t?.years);
    const died = year(p.years, 1);
    const places = s.places.length ? s.places : placesFromText(`${p.summary || ''} ${t?.details || ''}`);
    const score = (p.interest ?? 0) * 3 + p.stories.length * 2 + images.length + (md ? 4 : 0);
    return { p, born, died, gen: t?.generation ?? p.generation ?? 0, relation: t?.relation || p.relation, story: md, images, portrait, places, timeline: s.timeline, body: s.body, score };
  });
}

const RECENT = 1945; // born after this (or no story and no pictures) → "The family today"

function picture(m: Media, cls = '') {
  return `<figure class="${cls} reveal"><a href="${esc(m.page || m.url)}" target="_blank" rel="noopener"><img src="${esc(m.url)}" alt="${esc(m.caption || '')}" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('figure').remove()"></a>${m.caption ? `<figcaption>${esc(m.caption)}</figcaption>` : ''}</figure>`;
}

const mapSrc = (place: string, z = 6) => `https://maps.google.com/maps?q=${encodeURIComponent(place)}&z=${z}&output=embed`;

/** Every chapter opens with a picture: their photo, else a map of where they lived, else an archival plate. */
function leadVisual(c: Chapter, big: boolean, head: string) {
  const p = c.p;
  if (c.portrait && big)
    return `<section class="pin"><div class="pin-img"><img src="${esc(c.portrait.url)}" alt="${esc(p.name)}" referrerpolicy="no-referrer" onerror="this.closest('.pin').classList.add('noimg')"></div><div class="pin-card reveal">${head}</div></section>${c.portrait.caption ? `<p class="col credit">${esc(c.portrait.caption)}</p>` : ''}`;
  const plate = `<div class="plate"><span>${esc(String(c.born || ''))}</span><b>${esc(p.name)}</b><i>${esc(c.places[0]?.name || 'From the historical record')}</i></div>`;
  const visual = c.portrait
    ? `<figure class="lead"><img src="${esc(c.portrait.url)}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('figure').outerHTML=this.closest('figure').dataset.alt" >${c.portrait.caption ? `<figcaption>${esc(c.portrait.caption)}</figcaption>` : ''}</figure>`
    : c.places[0]
      ? `<figure class="lead map-lead"><iframe loading="lazy" title="Map of ${esc(c.places[0].name)}" src="${mapSrc(c.places[0].name, 5)}"></iframe><figcaption>${esc(c.places[0].name)}${c.born ? `, where ${esc(p.name.split(' ')[0])}’s story begins` : ''}</figcaption></figure>`
      : plate;
  return `<header class="ch-head reveal">${head}</header><div class="col wide reveal" data-alt="${esc(plate)}">${visual}</div>`.replace('this.closest(\'figure\').dataset.alt', 'this.closest(\'[data-alt]\').dataset.alt');
}

function chapterHtml(c: Chapter, i: number, big: boolean, opts: { cut?: boolean } = {}) {
  const p = c.p;
  const years = p.years || (c.born ? `b. ${c.born}` : '');
  const leadIsMap = !c.portrait && !!c.places[0];
  const rest = c.images.filter((m) => m !== c.portrait);
  let prose = c.body
    ? (marked.parse(c.body, { async: false }) as string)
    : `${p.summary ? `<p>${esc(p.summary)}</p>` : ''}${p.stories.map((s) => `<h3>${esc(s.title)}</h3><p>${esc(s.text)}${okUrl(s.source) ? ` <a class="src" href="${esc(s.source!)}" target="_blank" rel="noopener">Record</a>` : ''}</p>`).join('')}`;
  if (opts.cut) {
    // Preview: the opening paragraphs, fading out.
    const paras = prose.match(/<(p|h3)[\s\S]*?<\/\1>/g) || [];
    prose = paras.slice(0, 3).join('');
  }
  const quote = p.stories.slice().sort((a, b) => b.text.length - a.text.length)[0];
  const pull = quote ? quote.text.match(/^[^.!?]{40,170}[.!?]/)?.[0] || quote.title : '';
  const head = `<p class="kicker">${esc(c.relation || 'Chapter ' + (i + 1))}</p><h2>${esc(p.name)}</h2>${years ? `<p class="years">${esc(years)}</p>` : ''}`;
  const map = c.places.length && !(leadIsMap && c.places.length === 1)
    ? `<aside class="map reveal"><p class="label">Where ${esc(p.name.split(' ')[0])} lived</p>${leadIsMap ? '' : `<iframe loading="lazy" title="Map" src="${mapSrc(c.places[0].name)}"></iframe>`}<p class="places">${c.places.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join('<span>·</span>')}</p></aside>`
    : '';
  const timeline = c.timeline.length
    ? `<aside class="tl reveal"><p class="label">Timeline</p><ol>${c.timeline.map((t) => `<li><b>${esc(t.year)}</b><span>${esc(t.text)}</span></li>`).join('')}</ol></aside>`
    : '';
  const gallery = rest.length ? `<div class="gallery ${rest.length === 1 ? 'one' : ''}">${rest.slice(0, 7).map((m) => picture(m)).join('')}</div>` : '';
  const pq = pull && (big || i === 0) ? `<blockquote class="pull reveal">${esc(pull.replace(/^["“]|["”]$/g, ''))}</blockquote>` : '';
  // Pictures, the quote, the map and the timeline come early, between the paragraphs, so they're seen first.
  const parts = prose.split(/(?<=<\/p>)/);
  const mid = Math.min(2, parts.length);
  const body = `<div class="prose reveal ${opts.cut ? 'cut' : ''}">${parts.slice(0, mid).join('')}</div>${gallery}${pq}${timeline}${map}${parts.length > mid ? `<div class="prose reveal ${opts.cut ? 'cut' : ''}">${parts.slice(mid).join('')}</div>` : ''}`;
  return `<article class="chapter ${i === 0 ? 'first' : ''}" id="c${i}">${leadVisual(c, big, head)}<div class="col">${body}</div></article>`;
}

export function featureHtml({ profiles, people, written, person, owned = true, price = '' }: { profiles: Profile[]; people: Person[]; written: Map<string, string>; person?: string; owned?: boolean; price?: string }) {
  const chapters = buildChapters(profiles, people, written);
  const isRecent = (c: Chapter) => (c.born !== undefined && c.born > RECENT) || (!c.story && !c.images.length && !c.p.stories.length);
  const sortKey = (c: Chapter) => c.born ?? 1950 + c.gen * 25; // unknown birth year: estimate from the generation
  const past = chapters.filter((c) => !isRecent(c) || person);
  const today = person ? [] : chapters.filter((c) => isRecent(c));
  // Deep past first; within the same quarter-century, the most interesting life first.
  past.sort((a, b) => Math.floor(sortKey(a) / 25) - Math.floor(sortKey(b) / 25) || b.score - a.score || sortKey(a) - sortKey(b));
  today.sort((a, b) => sortKey(a) - sortKey(b));
  const top = [...past].sort((a, b) => b.score - a.score).slice(0, Math.max(3, Math.ceil(past.length / 3)));
  const FREE = person ? 1 : 3; // chapters shown before "download to continue"
  const shown = owned ? past : past.slice(0, FREE);
  const locked = owned ? [] : past.slice(FREE);

  const surname = (() => {
    const counts = new Map<string, number>();
    for (const c of chapters) {
      const w = c.p.name.split(/\s+/).filter((x) => /^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+$/.test(x));
      for (const x of w.slice(1)) counts.set(x, (counts.get(x) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'Family';
  })();
  const title = person ? person : `The ${surname} Family`;
  const coverC = past.find((c) => c.images.some((m) => m.kind === 'portrait')) || past.find((c) => c.portrait);
  const coverImg = coverC ? coverC.images.find((m) => m.kind === 'portrait') || coverC.portrait : undefined;
  const years = chapters.map((c) => c.born).filter((y): y is number => !!y);
  const first = years.length ? Math.min(...years) : undefined;
  const gens = new Set(chapters.map((c) => c.gen)).size;
  const storyCount = chapters.reduce((n, c) => n + c.p.stories.length, 0);
  const placeCount = new Set(chapters.flatMap((c) => c.places.map((x) => x.name))).size;
  const star = top[0];
  const dek = person
    ? esc(chapters[0]?.p.summary || '')
    : `${chapters.length} lives across ${gens} generation${gens === 1 ? '' : 's'}${first ? `, from ${first} to today` : ''}, recovered from the historical record${star?.p.summary ? ` — beginning with ${esc(star.p.name.split(' ')[0])}, ${esc(star.p.summary.replace(/^[^,;.]*?(was|is)\s+/i, '').slice(0, 130).replace(/[\s,;.]+\S*$/, ''))}` : ''}.`;

  let era = '';
  const body = shown
    .map((c, i) => {
      const e = c.born ? `${Math.floor(c.born / 100) * 100}s` : '';
      const name = e === '1900s' ? 'The Twentieth Century' : e === '1800s' ? 'The Nineteenth Century' : e === '1700s' ? 'The Eighteenth Century' : e === '1600s' ? 'The Seventeenth Century' : `The ${e}`;
      const divider = !person && e && e !== era ? `<section class="era reveal"><p class="label">${name}</p><b>${c.born}</b></section>` : '';
      if (e) era = e;
      return divider + chapterHtml(c, i, top.includes(c) || !!person, { cut: !owned && !!person });
    })
    .join('\n');
  const thumbs = locked.filter((c) => c.portrait).slice(0, 6);
  const paywall = !owned
    ? `<section class="more"><div class="fade"></div><div class="col"><p class="kicker">The story continues</p><h2>${locked.length ? `${locked.length} more ${locked.length === 1 ? 'life' : 'lives'}${today.length ? `, and the family today` : ''}` : 'Read the whole story'}</h2>
${thumbs.length ? `<div class="thumbs">${thumbs.map((c) => `<img src="${esc(c.portrait!.url)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`).join('')}</div>` : ''}
${locked.length ? `<ol class="next">${locked.slice(0, 8).map((c) => `<li><b>${esc(c.p.name)}</b><span>${esc([c.relation, c.p.years].filter(Boolean).join(' · '))}</span></li>`).join('')}${locked.length > 8 ? `<li class="andmore">and ${locked.length - 8} more</li>` : ''}</ol>` : ''}
<p class="pitch">Every chapter with its photographs, maps and timeline${today.length ? ', down to the family today' : ''} — yours to keep, print and share with the whole family.</p>
<button class="buy" onclick="parent.postMessage({gyh:'buy'},'*')">Download the full ${person ? 'story' : 'history'}${price ? ` · ${esc(price)}` : ''}</button></div></section>`
    : '';
  const todayHtml = owned && today.length
    ? `<section class="today"><div class="col wide"><p class="kicker">The story continues</p><h2>The Family Today</h2><div class="grid">${today
        .map((c) => `<div class="mini reveal">${c.portrait ? `<img src="${esc(c.portrait.url)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : `<span class="ini">${esc(c.p.name.split(' ').map((w) => w[0]).slice(0, 2).join(''))}</span>`}<div><b>${esc(c.p.name)}</b><span>${esc([c.relation, c.p.years].filter(Boolean).join(' · '))}</span>${c.p.summary ? `<p>${esc(c.p.summary.slice(0, 150))}</p>` : ''}</div></div>`)
        .join('')}</div></div></section>`
    : '';
  const cast = past.length > 2 ? `<nav class="cast reveal"><p class="label">In this story</p><ol>${past.map((c, i) => `<li><a ${i < shown.length ? `href="#c${i}"` : ''}><b>${esc(c.p.name)}</b><span>${esc(c.p.years || (c.born ? String(c.born) : ''))}</span></a></li>`).join('')}</ol></nav>` : '';
  const date = esc(new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }));

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — A Family History</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;0,8..60,700;1,8..60,400;1,8..60,500&family=Libre+Franklin:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--ink:#121212;--soft:#666;--faint:#999;--rule:#e2e2e2;--paper:#fff;--tone:#f7f5f0;--accent:#326891}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font:400 20px/1.6 'Source Serif 4',Georgia,'Times New Roman',serif;-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}img{display:block;max-width:100%}
.bar{position:fixed;top:0;left:0;height:3px;width:0;background:var(--ink);z-index:9}
.label,.kicker{font:700 11.5px/1.3 'Libre Franklin',Helvetica,Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--ink);margin:0 0 10px}
.col{max-width:600px;margin:0 auto;padding:0 20px}.col.wide{max-width:760px}
/* sepia, gently treated photographs everywhere */
.cover img,.pin-img img,.lead img,.gallery img,.thumbs img,.mini img{filter:sepia(.28) saturate(.85) contrast(1.04)}
/* cover: picture, then headline (as in a print feature) */
.cover{margin:0}.cover .pic{height:72vh;min-height:380px;overflow:hidden;background:#1b1917}.cover .pic img{width:100%;height:100%;object-fit:cover;animation:zoom 22s ease-out both}
.cover .credit{max-width:760px;margin:8px auto 0;padding:0 20px}
.cover .txt{max-width:720px;margin:0 auto;padding:34px 20px 8px;text-align:center}
.cover h1{font:700 clamp(40px,8.5vw,72px)/1.04 'Source Serif 4',Georgia,serif;letter-spacing:-.015em;margin:8px 0 16px}
.cover .dek{font:400 clamp(19px,2.6vw,23px)/1.45 'Source Serif 4',Georgia,serif;color:#363636;margin:0 auto;max-width:620px}
.by{font:500 13px/1.5 'Libre Franklin',sans-serif;color:var(--soft);margin:20px 0 0}.by b{color:var(--ink);font-weight:700}
.cover.plain .pic{display:none}.cover.plain .txt{padding-top:16vh}
.credit{font:400 12px/1.4 'Libre Franklin',sans-serif;color:var(--faint)}
.stats{display:flex;justify-content:center;gap:clamp(16px,5vw,56px);max-width:720px;margin:30px auto 0;padding:16px 20px;border-top:1px solid var(--ink);border-bottom:1px solid var(--rule);text-align:center;flex-wrap:wrap}
.stats b{display:block;font:700 28px/1.1 'Source Serif 4',serif}.stats span{font:600 10.5px 'Libre Franklin',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--soft)}
.cast{max-width:760px;margin:40px auto 0;padding:0 20px}.cast ol{list-style:none;margin:0;padding:0 0 6px;display:flex;gap:0;overflow-x:auto;scroll-snap-type:x mandatory}
.cast li{scroll-snap-align:start;flex:0 0 auto;border-left:1px solid var(--rule);padding:0 16px}.cast li:first-child{border:0;padding-left:0}
.cast a{display:block;color:var(--ink);min-width:118px;max-width:170px}.cast b{display:block;font:600 14px/1.3 'Libre Franklin',sans-serif}.cast span{font:400 13px 'Libre Franklin',sans-serif;color:var(--soft)}
/* era */
.era{text-align:center;padding:72px 20px 10px}.era .label{display:flex;align-items:center;gap:14px;justify-content:center;color:var(--soft)}
.era .label::before,.era .label::after{content:"";height:1px;width:48px;background:var(--rule)}
.era b{display:block;font:400 clamp(56px,12vw,96px)/1 'Source Serif 4',serif;letter-spacing:-.02em;margin-top:6px}
/* chapter */
.chapter{padding:34px 0 30px}.chapter+.chapter{border-top:1px solid var(--rule);margin-top:20px}
.ch-head{text-align:center;max-width:640px;margin:0 auto 22px;padding:0 20px}
.chapter h2{font:700 clamp(32px,6.5vw,46px)/1.08 'Source Serif 4',serif;letter-spacing:-.01em;margin:0}
.years{font:italic 400 19px 'Source Serif 4',serif;color:var(--soft);margin:8px 0 0}
.lead{margin:0}.lead img{width:100%;max-height:78vh;object-fit:cover;background:var(--tone)}
.map-lead iframe{width:100%;aspect-ratio:16/10;border:0;display:block;filter:grayscale(.55) sepia(.25) contrast(1.05)}
figcaption,.pin-cap{font:400 13px/1.45 'Libre Franklin',sans-serif;color:var(--soft);margin-top:8px}
.plate{aspect-ratio:16/9;background:#26211c;color:#efe6d6;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;border:1px solid #3a332b;box-shadow:inset 0 0 0 10px #26211c,inset 0 0 0 11px #5c5040}
.plate span{font:400 15px 'Libre Franklin',sans-serif;letter-spacing:.3em;color:#bda77f}.plate b{font:600 clamp(24px,5vw,34px)/1.15 'Source Serif 4',serif;margin:10px 0}.plate i{font:italic 16px 'Source Serif 4',serif;color:#cdbb9a}
.pin{position:relative;height:180vh}
.pin-img{position:sticky;top:0;height:100vh;overflow:hidden;background:#1b1917}
.pin-img img{width:100%;height:100%;object-fit:cover;transform:scale(1.06);transition:transform 1.4s ease-out}.pin.on .pin-img img{transform:scale(1)}
.pin-card{position:absolute;top:68vh;left:16px;right:16px;margin:0 auto;max-width:560px;background:#fff;padding:26px 24px 24px;text-align:center;z-index:1}
.pin.noimg{height:auto}.pin.noimg .pin-img{display:none}.pin.noimg .pin-card{position:relative;top:0;left:0;right:0;margin:0 auto}
.col.credit{margin-top:8px}
.prose p{margin:0 0 1.15em}.prose h2,.prose h3{font:700 23px/1.3 'Source Serif 4',serif;margin:1.5em 0 .5em}
.chapter.first .prose:first-child>p:first-of-type::first-letter{float:left;font:700 4.4em/.8 'Source Serif 4',serif;padding:.08em .08em 0 0}
.prose ul{padding-left:1.1em}.src{font:600 13px 'Libre Franklin',sans-serif}
.prose.cut:last-of-type{-webkit-mask-image:linear-gradient(#000 55%,transparent);mask-image:linear-gradient(#000 55%,transparent)}
.pull{margin:34px 0;padding:0;text-align:center;font:500 italic clamp(24px,4.4vw,30px)/1.32 'Source Serif 4',serif}
.pull::before,.pull::after{content:"";display:block;width:60px;height:1px;background:var(--ink);margin:0 auto 18px}.pull::after{margin:18px auto 0}
.gallery{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:30px -20px}.gallery.one{grid-template-columns:1fr}
.gallery figure{margin:0}.gallery figure:first-child:not(:only-child){grid-column:1/-1}
.gallery img{width:100%;aspect-ratio:4/3;object-fit:cover;background:var(--tone)}.gallery figure:first-child img{aspect-ratio:3/2}
.gallery figcaption{padding:0 20px 0 0}.gallery figure:nth-child(even) figcaption,.gallery figure:first-child figcaption{padding-left:20px}
@media (min-width:640px){.gallery{margin:30px 0}.gallery figcaption{padding:0!important}}
.map,.tl{margin:30px 0;padding-top:12px;border-top:1px solid var(--ink)}
.map iframe{width:100%;height:280px;border:0;filter:grayscale(.55) sepia(.25) contrast(1.05)}
.places{font:500 14px/1.7 'Libre Franklin',sans-serif;margin:8px 0 0}.places span{color:var(--faint);margin:0 7px}
.tl ol{list-style:none;margin:0;padding:0}
.tl li{display:grid;grid-template-columns:86px 1fr;gap:12px;padding:9px 0;border-bottom:1px solid var(--rule);font:400 15px/1.45 'Libre Franklin',sans-serif}
.tl b{font:700 15px 'Libre Franklin',sans-serif}
/* paywall */
.more{position:relative;padding:10px 0 70px;text-align:center}.more .fade{height:60px;background:linear-gradient(rgba(255,255,255,0),#fff);margin-top:-60px;position:relative}
.more h2{font:700 clamp(28px,5.6vw,38px)/1.15 'Source Serif 4',serif;margin:0 0 22px}
.thumbs{display:flex;justify-content:center;margin:0 0 22px}.thumbs img{width:64px;height:80px;object-fit:cover;margin:0 -6px;border:3px solid #fff;filter:sepia(.3) blur(1.5px)}
.next{list-style:none;margin:0 auto 22px;padding:0;max-width:440px;text-align:left}.next li{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--rule);font:400 15px 'Libre Franklin',sans-serif;filter:blur(.3px)}
.next b{font-weight:600}.next span{color:var(--soft);text-align:right}.next .andmore{color:var(--soft);justify-content:center}
.pitch{font:400 17px/1.5 'Source Serif 4',serif;color:#363636;margin:0 auto 22px;max-width:460px}
.buy{font:700 15px 'Libre Franklin',sans-serif;letter-spacing:.02em;background:var(--ink);color:#fff;border:0;border-radius:3px;padding:16px 26px;cursor:pointer;width:100%;max-width:440px}
/* family today */
.today{background:var(--tone);margin-top:40px;padding:60px 0 70px}.today h2{font:700 clamp(30px,5.5vw,40px)/1.1 'Source Serif 4',serif;margin:0 0 26px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:0 28px}
.mini{display:flex;gap:14px;padding:16px 0;border-top:1px solid #ddd8cd}.mini img,.mini .ini{flex:0 0 56px;width:56px;height:56px;border-radius:50%;object-fit:cover}
.mini .ini{display:flex;align-items:center;justify-content:center;background:#ddd6c8;color:#555;font:600 18px 'Source Serif 4',serif}
.mini b{display:block;font:600 16px/1.3 'Libre Franklin',sans-serif}.mini span{display:block;font:400 13px 'Libre Franklin',sans-serif;color:var(--soft)}.mini p{font-size:15px;line-height:1.45;margin:6px 0 0;color:#333}
footer{max-width:600px;margin:0 auto;padding:40px 20px 70px;font:400 13px/1.5 'Libre Franklin',sans-serif;color:var(--soft);border-top:1px solid var(--rule)}
/* motion */
.reveal{opacity:0;transform:translateY(22px);transition:opacity .8s ease,transform .8s cubic-bezier(.2,.7,.2,1)}.reveal.on{opacity:1;transform:none}
@keyframes zoom{from{transform:scale(1.1)}to{transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.reveal{opacity:1;transform:none;transition:none}.cover .pic img{animation:none}.pin-img img{transform:none}}
@page{size:Letter;margin:.6in .65in .7in}@page:first{margin:0}
@media print{body{font-size:11.5pt;line-height:1.55}.bar,.cast,.map iframe,.map-lead,.more,.cover .credit{display:none!important}
.reveal{opacity:1!important;transform:none!important}.col,.col.wide{max-width:none;padding:0}
.cover{page-break-after:always;height:11in;display:flex;flex-direction:column}.cover .pic{height:6.6in;min-height:0}.cover .pic img{animation:none}
.cover .txt{padding:.5in .8in 0}.cover h1{font-size:46pt}.cover .dek{font-size:15pt}.cover.plain .txt{padding-top:3in}
.stats{margin-top:0;page-break-inside:avoid}.era{padding:.2in 0 0;page-break-after:avoid}.era b{font-size:54pt}
.chapter{page-break-before:always;border:0!important;margin:0;padding:0}.ch-head{page-break-after:avoid;margin-bottom:.15in}
.pin{height:auto}.pin-img{position:relative;height:5.4in;top:0}.pin-img img{transform:none!important}.pin-card{position:relative;top:0;left:0;right:0;margin:-.7in auto 0;max-width:5.2in;box-shadow:0 0 0 1px #e2e2e2}
.col.credit{padding:0}.lead img{max-height:5.2in}.plate{aspect-ratio:auto;height:2.6in}
.prose p{orphans:3;widows:3}.gallery{margin:.25in 0}.gallery figure,.tl li,.pull,.mini,.plate,.lead{break-inside:avoid}
.gallery img{aspect-ratio:4/3}.gallery figure:first-child img{aspect-ratio:16/9;max-height:4in}
.today{page-break-before:always;background:none;margin:0;padding:0}footer{border:0;padding-top:.3in}}
</style></head><body>
<div class="bar" id="bar"></div>
<header class="cover ${coverImg ? '' : 'plain'}">${coverImg ? `<div class="pic"><img src="${esc(coverImg.url)}" alt="" referrerpolicy="no-referrer" onerror="this.closest('.cover').classList.add('plain')"></div>${coverImg.caption ? `<p class="credit">${esc(coverImg.caption)}</p>` : ''}` : ''}
<div class="txt"><p class="kicker">${person ? 'A Life Story' : 'A Family History'}</p><h1>${esc(title)}</h1><p class="dek">${dek}</p>
<p class="by">Researched from the historical record by <b>GetYourHistory</b> · ${date}</p></div></header>
${person ? '' : `<div class="stats"><div><b>${chapters.length}</b><span>People</span></div><div><b>${gens}</b><span>Generations</span></div>${first ? `<div><b>${first}</b><span>Earliest record</span></div>` : ''}${placeCount ? `<div><b>${placeCount}</b><span>Places</span></div>` : ''}<div><b>${storyCount}</b><span>Stories</span></div></div>`}
${cast}
${body}
${paywall}
${todayHtml}
<footer>Compiled from public historical records by GetYourHistory.com. Photographs and records link to their sources.</footer>
<script>
(function(){var io='IntersectionObserver' in window?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('on');io.unobserve(e.target)}})},{threshold:0,rootMargin:'0px 0px -8% 0px'}):null;
document.querySelectorAll('.reveal,.pin').forEach(function(el){io?io.observe(el):el.classList.add('on')});
var bar=document.getElementById('bar');addEventListener('scroll',function(){var h=document.documentElement;bar.style.width=(100*h.scrollTop/Math.max(1,h.scrollHeight-h.clientHeight))+'%'},{passive:true});
addEventListener('beforeprint',function(){document.querySelectorAll('.reveal').forEach(function(el){el.classList.add('on')})});})();
</script></body></html>`;
}
