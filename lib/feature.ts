// The family history as a long-form, magazine-style feature: one self-contained HTML page.
// Deep past first (oldest photos and lives open the story), the most interesting lives get the big
// full-screen treatment, the living and recent relatives close it in a compact "family today" section.
// Scroll effects: fade-in reveals, full-bleed pinned photos the text scrolls over, slow zooms,
// a reading-progress bar. All motion turns off for reduced-motion and for print (Save as PDF).

import { BETA_FREE } from './free';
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
    // A photo the family confirmed is the portrait; otherwise the best one the records gave.
    const own = images.find((m) => m.kind === 'portrait' && (m as { confirmed?: boolean }).confirmed) || images.find((m) => m.kind === 'portrait' && !(m as { relative?: boolean }).relative);
    const portrait = own || images.find((m) => !(m as { relative?: boolean }).relative) || images[0];
    const born = year(p.years) ?? year(t?.years);
    const died = year(p.years, 1);
    const places = s.places.length ? s.places : placesFromText(`${p.summary || ''} ${t?.details || ''}`);
    const score = (p.interest ?? 0) * 3 + p.stories.length * 2 + images.length + (md ? 4 : 0);
    return { p, born, died, gen: t?.generation ?? p.generation ?? 0, relation: t?.relation || p.relation, story: md, images, portrait, places, timeline: s.timeline, body: s.body, score };
  });
}

const RECENT = 1945; // born after this (or no story and no pictures) → "The family today"

const host = (u?: string) => {
  try {
    return new URL(u || '').hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

function picture(m: Media, cls = '') {
  const src = host(m.page || m.url);
  return `<figure class="${cls} reveal"><a class="frame" href="${esc(m.page || m.url)}" target="_blank" rel="noopener"><img src="${esc(m.url)}" alt="${esc(m.caption || '')}" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('figure').remove()"></a><figcaption>${m.caption ? `<b>${esc(m.caption)}</b>` : ''}${src ? `<span class="srcl">Source: ${esc(src)}</span>` : ''}</figcaption></figure>`;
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
  // Chapter heading (Figma): "CHAPTER 3 · 1846–1913", the best story's title, then who it is about.
  const best = p.stories.slice().sort((a, b) => b.text.length - a.text.length)[0];
  const storyTitle = best?.title && best.title.length < 70 ? best.title : '';
  const head = `<p class="kicker">Chapter ${i + 1}${years ? ` · ${esc(years)}` : ''}</p><h2>${esc(storyTitle || p.name)}</h2><p class="who">${esc(storyTitle ? p.name : '')}${storyTitle && c.relation ? ' · ' : ''}${esc(c.relation || '')}</p>`;
  const map = c.places.length && !(leadIsMap && c.places.length === 1)
    ? `<aside class="map reveal"><h3 class="sub">Where ${esc(p.name.split(' ')[0])} lived</h3>${leadIsMap ? '' : `<iframe loading="lazy" title="Map" src="${mapSrc(c.places[0].name)}"></iframe>`}<ol class="places">${c.places.map((x, k) => `<li><span class="n">${k + 1}</span><span><b>${esc(x.name)}</b><a href="${esc(x.url)}" target="_blank" rel="noopener">Open the map</a></span></li>`).join('')}</ol></aside>`
    : '';
  const timeline = c.timeline.length
    ? `<aside class="tl reveal"><h3 class="sub">Timeline</h3><ol>${c.timeline.map((t) => `<li><b>${esc(t.year)}</b><span>${esc(t.text)}</span></li>`).join('')}</ol></aside>`
    : '';
  const gallery = rest.length ? `<div class="gallery ${rest.length === 1 ? 'one' : ''}">${rest.slice(0, 7).map((m) => picture(m)).join('')}</div>` : '';
  const pq = pull && (big || i === 0) ? `<blockquote class="pull reveal">${esc(pull.replace(/^["“]|["”]$/g, ''))}</blockquote>` : '';
  // Pictures, the quote, the map and the timeline come early, between the paragraphs, so they're seen first.
  const parts = prose.split(/(?<=<\/p>)/);
  const mid = Math.min(2, parts.length);
  const body = `<div class="prose reveal ${opts.cut ? 'cut' : ''}">${parts.slice(0, mid).join('')}</div>${gallery}${pq}${timeline}${map}${parts.length > mid ? `<div class="prose reveal ${opts.cut ? 'cut' : ''}">${parts.slice(mid).join('')}</div>` : ''}`;
  return `<article class="chapter ${i === 0 ? 'first' : ''}" id="c${i}">${leadVisual(c, big, head)}<div class="col">${body}</div></article>`;
}

export function featureHtml({ profiles, people, written, person, owned = true, price = '', actions = true }: { profiles: Profile[]; people: Person[]; written: Map<string, string>; person?: string; owned?: boolean; price?: string; actions?: boolean }) {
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
  const last = years.length ? Math.max(...years) : undefined;
  const span = first && last && last > first ? `${first}–${last}` : first ? String(first) : '';
  // The family tree in miniature: the person it starts from, their parents, and how far back it goes.
  const treeHtml = (() => {
    if (person || !people.length) return '';
    const root = people.find((x) => (x.generation ?? 0) === 0) || people[0];
    const parents = people.filter((x) => x.of && fold(x.of) === fold(root.name) && /^(father|mother)$/i.test(x.rel || '')).slice(0, 2);
    const older = people.filter((x) => (x.generation ?? 0) < -1).length;
    const gp = people.filter((x) => (x.generation ?? 0) === -2).length;
    const box = (x: Person, dark = false) => `<div class="tbox${dark ? ' dark' : ''}"><b>${esc(x.name)}</b><span>${esc(x.years || '')}</span></div>`;
    return `<section class="col tree reveal"><h3 class="sub">The family tree</h3>${box(root, true)}${parents.length ? `<div class="tlink"></div><div class="trow">${parents.map((x) => box(x)).join('')}</div>` : ''}${older ? `<p class="more-t"><b>${gp ? `${gp} grandparent${gp === 1 ? '' : 's'} and ` : ''}${older - gp > 0 ? `${older - gp} older relative${older - gp === 1 ? '' : 's'}` : ''}</b>${first ? `<span>Back to ${first}</span>` : ''}</p>` : ''}</section>`;
  })();
  const film = actions && !person ? `<section class="col reveal"><h3 class="sub">See it as a film</h3><button class="film" onclick="parent.postMessage({gyh:'film'},'*')"><b>This is the history of ${esc(title.replace(/^The /, 'the '))}</b><span class="play"><svg width="22" height="22" viewBox="0 0 24 24" fill="#FAF5EC" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></span><i>Preview free</i></button></section>` : '';
  const chapterList = shown.length > 1 ? `<section class="col reveal"><h3 class="sub">Chapters</h3><ol class="chs">${shown.map((c, i) => `<li><a href="#c${i}"><span><i>${esc(c.p.years || (c.born ? String(c.born) : ''))}</i><b>${esc((c.p.stories.slice().sort((a, b) => b.text.length - a.text.length)[0]?.title || '').length < 70 && c.p.stories.length ? c.p.stories.slice().sort((a, b) => b.text.length - a.text.length)[0].title : c.p.name)}</b></span><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#261D2D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></a></li>`).join('')}</ol></section>` : '';
  const downloads = actions ? `<section class="col dl reveal"><button class="b1" onclick="parent.postMessage({gyh:'choose',kind:'film'},'*')">Download the film · ${BETA_FREE ? 'free in beta' : 'from $4.99'}</button><button class="b2" onclick="parent.postMessage({gyh:'choose',kind:'docs'},'*')">Download documents · ${BETA_FREE ? 'free in beta' : 'from $0.99'}</button><button class="b3" onclick="parent.postMessage({gyh:'save'},'*')">Save it for later</button></section>` : '';

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — A Family History</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;1,9..144,400&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
:root{--ink:#261D2D;--soft:#54445E;--faint:#8a7b93;--rule:#D1C4B2;--paper:#FAF5EC;--tone:#EFE6D6;--accent:#8A2340;--rose:#C4526B;--lilac:#7E6596}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font:400 19px/1.62 'Fraunces',Georgia,serif;-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}img{display:block;max-width:100%}
.bar{position:fixed;top:0;left:0;height:3px;width:0;background:var(--accent);z-index:9}
.label,.kicker{font:500 13px/18px 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);margin:0 0 10px}
.col{max-width:600px;margin:0 auto;padding:0 20px}.col.wide{max-width:760px}
.cover img,.pin-img img,.lead img,.gallery img,.thumbs img,.mini img{filter:sepia(.28) saturate(.85) contrast(1.04)}
/* cover: a photograph, then the dark title card (Figma "Your story") */
.cover{margin:0;display:flex;flex-direction:column}.cover .pic{height:62vh;min-height:340px;overflow:hidden;background:#1b1520}.cover .pic img{width:100%;height:100%;object-fit:cover;animation:zoom 22s ease-out both}
.cover .txt{position:relative;max-width:640px;margin:-90px auto 0;background:var(--ink);color:var(--paper);border-radius:8px;padding:40px 26px;z-index:1;width:calc(100% - 40px)}
.cover .txt .kicker{color:var(--rule)}
.cover h1{font:600 clamp(36px,7vw,54px)/1.08 'Fraunces',Georgia,serif;letter-spacing:-.015em;margin:4px 0 12px}
.cover .dek{font:400 18px/28px 'Fraunces',Georgia,serif;color:var(--rule);margin:0}
.by{font:400 13px/18px 'IBM Plex Mono',monospace;color:#b9aac4;margin:18px 0 0}.by b{color:var(--paper);font-weight:500}
.cover.plain .pic{display:none}.cover.plain .txt{margin-top:28px}
.cover>.credit{order:3;max-width:640px;margin:10px auto 0;padding:0 20px;width:100%}
.credit{font:400 13px/18px 'IBM Plex Mono',monospace;color:var(--soft)}
.stats{display:flex;justify-content:center;gap:clamp(16px,5vw,48px);max-width:640px;margin:26px auto 0;padding:16px 20px;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);text-align:center;flex-wrap:wrap}
.stats b{display:block;font:600 28px/1.1 'Fraunces',serif}.stats span{font:500 11px 'IBM Plex Mono',monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--soft)}
.cast{max-width:760px;margin:36px auto 0;padding:0 20px}.cast ol{list-style:none;margin:0;padding:0 0 6px;display:flex;overflow-x:auto;scroll-snap-type:x mandatory}
.cast li{scroll-snap-align:start;flex:0 0 auto;border-left:1px solid var(--rule);padding:0 16px}.cast li:first-child{border:0;padding-left:0}
.cast a{display:block;color:var(--ink);min-width:118px;max-width:170px}.cast b{display:block;font:600 15px/1.3 'DM Sans',sans-serif}.cast span{font:400 13px 'IBM Plex Mono',monospace;color:var(--soft)}
/* era */
.era{text-align:center;padding:64px 20px 6px}.era .label{display:flex;align-items:center;gap:14px;justify-content:center;color:var(--soft)}
.era .label::before,.era .label::after{content:"";height:1px;width:48px;background:var(--rule)}
.era b{display:block;font:400 clamp(56px,12vw,92px)/1 'Fraunces',serif;letter-spacing:-.02em;margin-top:6px;color:var(--accent)}
/* chapter */
.chapter{padding:30px 0 26px}.chapter+.chapter{border-top:1px solid var(--rule);margin-top:16px}
.ch-head{max-width:600px;margin:0 auto 18px;padding:0 20px}
.chapter h2{font:600 clamp(28px,5.5vw,38px)/1.15 'Fraunces',serif;letter-spacing:-.01em;margin:0}
.who{font:400 13px/18px 'IBM Plex Mono',monospace;color:var(--soft);margin:8px 0 0}.who:empty{display:none}
.years{font:italic 400 18px 'Fraunces',serif;color:var(--soft);margin:8px 0 0}
.lead{margin:0;background:var(--tone);padding:14px}.lead img{width:100%;max-height:72vh;object-fit:cover}
.map-lead{padding:0;background:none}.map-lead iframe{width:100%;aspect-ratio:16/10;border:0;display:block;border-radius:8px;filter:grayscale(.5) sepia(.25) contrast(1.05)}
figcaption,.pin-cap{display:flex;flex-direction:column;gap:3px;font:400 13px/18px 'IBM Plex Mono',monospace;color:var(--soft);margin-top:10px}
figcaption b{font:600 16px/22px 'DM Sans',sans-serif;color:var(--ink)}.srcl{color:var(--accent)}
.plate{aspect-ratio:16/9;background:var(--ink);color:var(--paper);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;border-radius:8px}
.plate span{font:500 14px 'IBM Plex Mono',monospace;letter-spacing:.3em;color:var(--rule)}.plate b{font:600 clamp(24px,5vw,32px)/1.15 'Fraunces',serif;margin:10px 0}.plate i{font:italic 17px 'Fraunces',serif;color:var(--rule)}
.pin{position:relative;height:180vh}
.pin-img{position:sticky;top:0;height:100vh;overflow:hidden;background:#1b1520}
.pin-img img{width:100%;height:100%;object-fit:cover;transform:scale(1.06);transition:transform 1.4s ease-out}.pin.on .pin-img img{transform:scale(1)}
.pin-card{position:absolute;top:66vh;left:16px;right:16px;margin:0 auto;max-width:560px;background:var(--paper);padding:26px 24px 24px;border-radius:8px;z-index:1}
.pin.noimg{height:auto}.pin.noimg .pin-img{display:none}.pin.noimg .pin-card{position:relative;top:0;left:0;right:0;margin:0 auto}
.col.credit{margin-top:8px}
.prose p{margin:0 0 1.1em;font-size:18px;line-height:28px}.prose h2,.prose h3{font:600 24px/30px 'Fraunces',serif;margin:1.4em 0 .5em}
.chapter.first .prose:first-child>p:first-of-type::first-letter{float:left;font:600 4.2em/.82 'Fraunces',serif;padding:.06em .08em 0 0;color:var(--accent)}
.prose ul{padding-left:1.1em}.src{font:500 13px 'IBM Plex Mono',monospace}
.prose.cut:last-of-type{-webkit-mask-image:linear-gradient(#000 55%,transparent);mask-image:linear-gradient(#000 55%,transparent)}
.pull{margin:30px 0;padding:22px 24px;background:var(--tone);border-radius:8px;font:400 italic clamp(22px,4.2vw,27px)/1.35 'Fraunces',serif}
.gallery{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin:28px 0}.gallery.one{grid-template-columns:1fr}
.gallery figure{margin:0}.gallery figure:first-child:not(:only-child){grid-column:1/-1}
.gallery .frame{display:block;background:var(--tone);padding:10px}.gallery figure:first-child .frame{padding:14px}
.gallery img{width:100%;aspect-ratio:4/5;object-fit:cover;background:var(--rule)}.gallery figure:first-child img{aspect-ratio:4/3}
h3.sub{font:600 24px/30px 'Fraunces',serif;margin:0 0 12px}
.map,.tl{margin:30px 0}
.map iframe{width:100%;height:260px;border:0;border-radius:8px 8px 0 0;filter:grayscale(.5) sepia(.25) contrast(1.05);display:block}
.places{list-style:none;margin:0;padding:20px;background:var(--tone);border-radius:0 0 8px 8px;display:flex;flex-direction:column;gap:16px}
.map h3.sub+.places{border-radius:8px}
.places li{display:flex;gap:12px}.places .n{flex:none;width:24px;height:24px;border-radius:12px;background:var(--accent);color:var(--paper);font:600 13px/24px 'DM Sans',sans-serif;text-align:center}
.places b{display:block;font:600 16px/22px 'DM Sans',sans-serif}.places a{font:400 13px/18px 'IBM Plex Mono',monospace;color:var(--soft)}
.tl ol{list-style:none;margin:0;padding:0}
.tl li{display:grid;grid-template-columns:92px 1fr;gap:12px;padding:12px 0;border-bottom:1px solid var(--rule);font:400 16px/22px 'DM Sans',sans-serif}
.tl b{font:500 13px/22px 'IBM Plex Mono',monospace;color:var(--accent);text-transform:uppercase}
/* film, tree, chapters, downloads (Figma "Your story") */
.film{margin:0;width:100%;height:188px;border:0;border-radius:8px;background:#000;color:var(--paper);padding:24px;display:flex;flex-direction:column;align-items:flex-start;gap:16px;text-align:left;cursor:pointer}
.film b{font:600 24px/30px 'Fraunces',serif}.film .play{width:56px;height:56px;border-radius:28px;background:var(--accent);display:flex;align-items:center;justify-content:center}.film i{font:normal 400 13px 'IBM Plex Mono',monospace;color:var(--rule)}
section.col{margin-top:40px}
.tree{display:flex;flex-direction:column;align-items:center}.tree h3.sub{align-self:flex-start}
.tbox{width:100%;max-width:260px;padding:12px;border-radius:8px;background:var(--tone);text-align:center}.tbox.dark{background:var(--ink);color:var(--paper)}
.tbox b{display:block;font:600 16px/22px 'DM Sans',sans-serif}.tbox span{font:400 13px/18px 'IBM Plex Mono',monospace;color:var(--soft)}.tbox.dark span{color:var(--rule)}
.tlink{width:50%;height:20px;border:1px solid var(--lilac);border-bottom:0;margin-top:4px}
.trow{align-self:stretch;display:flex;gap:12px}.trow .tbox{flex:1;max-width:none}
.more-t{margin:14px 0 0;text-align:center}.more-t b{display:block;font:600 16px/22px 'DM Sans',sans-serif}.more-t span{font:400 13px 'DM Sans',sans-serif;color:var(--soft)}
.chs{list-style:none;margin:0;padding:0}.chs a{display:flex;align-items:center;gap:12px;padding:16px 0;border-bottom:1px solid var(--rule);color:var(--ink);text-decoration:none}
.chs a>span{flex:1;display:flex;flex-direction:column;gap:4px}.chs i{font:normal 500 13px/18px 'IBM Plex Mono',monospace;color:var(--soft);text-transform:uppercase;letter-spacing:.06em}.chs b{font:600 18px/24px 'Fraunces',serif}
.dl{display:flex;flex-direction:column;gap:8px;padding-bottom:12px}
.dl button{height:56px;border-radius:8px;font:600 16px 'DM Sans',sans-serif;cursor:pointer}
.dl .b1{border:0;background:var(--accent);color:var(--paper)}.dl .b2{border:1px solid var(--accent);background:transparent;color:var(--ink)}.dl .b3{height:44px;border:0;background:transparent;color:var(--accent)}
/* paywall */
.more{position:relative;padding:10px 0 60px;text-align:center}.more .fade{height:60px;background:linear-gradient(rgba(250,245,236,0),var(--paper));margin-top:-60px;position:relative}
.more h2{font:600 clamp(28px,5.6vw,36px)/1.15 'Fraunces',serif;margin:0 0 22px}
.thumbs{display:flex;justify-content:center;margin:0 0 22px}.thumbs img{width:64px;height:80px;object-fit:cover;margin:0 -6px;border:3px solid var(--paper);filter:sepia(.3) blur(1.5px)}
.next{list-style:none;margin:0 auto 22px;padding:0;max-width:440px;text-align:left}.next li{display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--rule);font:400 15px 'DM Sans',sans-serif}
.next b{font-weight:600}.next span{color:var(--soft);text-align:right}.next .andmore{color:var(--soft);justify-content:center}
.pitch{font:400 18px/28px 'Fraunces',serif;margin:0 auto 22px;max-width:460px}
.buy{font:600 16px 'DM Sans',sans-serif;background:var(--accent);color:var(--paper);border:0;border-radius:8px;height:56px;padding:0 26px;cursor:pointer;width:100%;max-width:440px}
/* family today */
.today{background:var(--tone);margin-top:40px;padding:56px 0 64px}.today h2{font:600 clamp(30px,5.5vw,38px)/1.1 'Fraunces',serif;margin:0 0 24px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:0 28px}
.mini{display:flex;gap:14px;padding:16px 0;border-top:1px solid var(--rule)}.mini img,.mini .ini{flex:0 0 56px;width:56px;height:56px;border-radius:50%;object-fit:cover}
.mini .ini{display:flex;align-items:center;justify-content:center;background:var(--rule);color:var(--soft);font:600 18px 'Fraunces',serif}
.mini b{display:block;font:600 16px/1.3 'DM Sans',sans-serif}.mini span{display:block;font:400 13px 'IBM Plex Mono',monospace;color:var(--soft)}.mini p{font:400 15px/1.45 'DM Sans',sans-serif;margin:6px 0 0}
footer{max-width:600px;margin:40px auto 0;padding:30px 20px 70px;font:400 13px/1.5 'DM Sans',sans-serif;color:var(--soft);border-top:1px solid var(--rule)}
/* motion */
.reveal{opacity:0;transform:translateY(22px);transition:opacity .8s ease,transform .8s cubic-bezier(.2,.7,.2,1)}.reveal.on{opacity:1;transform:none}
@keyframes zoom{from{transform:scale(1.1)}to{transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.reveal{opacity:1;transform:none;transition:none}.cover .pic img{animation:none}.pin-img img{transform:none}}
@page{size:Letter;margin:.6in .65in .7in}@page:first{margin:0}
@media print{body{font-size:11.5pt;line-height:1.55}.bar,.cast,.map iframe,.map-lead,.more,.film,.dl,.chs{display:none!important}
.reveal{opacity:1!important;transform:none!important}.col,.col.wide{max-width:none;padding:0}
.cover{page-break-after:always;height:11in;display:flex;flex-direction:column}.cover .pic{height:6.4in;min-height:0}.cover .pic img{animation:none}
.cover .txt{margin:-.6in .6in 0;width:auto}.cover.plain .txt{margin-top:3in}
.stats{page-break-inside:avoid}.era{padding:.2in 0 0;page-break-after:avoid}.era b{font-size:54pt}
.chapter{page-break-before:always;border:0!important;margin:0;padding:0}.ch-head{page-break-after:avoid;margin-bottom:.15in}
.pin{height:auto}.pin-img{position:relative;height:5.4in;top:0}.pin-img img{transform:none!important}.pin-card{position:relative;top:0;left:0;right:0;margin:-.7in auto 0;max-width:5.2in;box-shadow:0 0 0 1px var(--rule)}
.lead img{max-height:5.2in}.plate{aspect-ratio:auto;height:2.6in}
.prose p{orphans:3;widows:3}.gallery figure,.tl li,.pull,.mini,.plate,.lead,.tree{break-inside:avoid}
.today{page-break-before:always;background:none;margin:0;padding:0}footer{border:0}}
</style></head><body>
<div class="bar" id="bar"></div>
<header class="cover ${coverImg ? '' : 'plain'}">${coverImg ? `<div class="pic"><img src="${esc(coverImg.url)}" alt="" referrerpolicy="no-referrer" onerror="this.closest('.cover').classList.add('plain')"></div>${coverImg.caption ? `<p class="credit">${esc(coverImg.caption)}</p>` : ''}` : ''}
<div class="txt"><p class="kicker">${person ? 'A life story' : `${gens} generation${gens === 1 ? '' : 's'}${span ? ` · ${span}` : ''}`}</p><h1>${esc(title)}</h1><p class="dek">${dek}</p>
<p class="by">Researched from the historical record by <b>Pastworthy</b> · ${date}</p></div></header>
${person ? '' : `<div class="stats"><div><b>${chapters.length}</b><span>People</span></div><div><b>${gens}</b><span>Generations</span></div>${first ? `<div><b>${first}</b><span>Earliest record</span></div>` : ''}${placeCount ? `<div><b>${placeCount}</b><span>Places</span></div>` : ''}<div><b>${storyCount}</b><span>Stories</span></div></div>`}
${cast}
${body}
${paywall}
${todayHtml}
${film}
${treeHtml}
${owned ? chapterList : ''}
${downloads}
<footer>Compiled from public historical records by Pastworthy.com. Photographs and records link to their sources.</footer>
<script>
(function(){var io='IntersectionObserver' in window?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('on');io.unobserve(e.target)}})},{threshold:0,rootMargin:'0px 0px -8% 0px'}):null;
document.querySelectorAll('.reveal,.pin').forEach(function(el){io?io.observe(el):el.classList.add('on')});
var bar=document.getElementById('bar');addEventListener('scroll',function(){var h=document.documentElement;bar.style.width=(100*h.scrollTop/Math.max(1,h.scrollHeight-h.clientHeight))+'%'},{passive:true});
addEventListener('beforeprint',function(){document.querySelectorAll('.reveal').forEach(function(el){el.classList.add('on')})});})();
</script></body></html>`;
}
