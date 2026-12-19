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
  let body = md.replace(/\[!\[([^\]]*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)|!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, c1, u1, page, c2, u2) => {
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
    const images = all.filter((m) => !seen.has(m.url) && seen.add(m.url));
    const portrait = images.find((m) => m.kind === 'portrait') || images[0];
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

function chapterHtml(c: Chapter, i: number, big: boolean) {
  const p = c.p;
  const years = p.years || (c.born ? `b. ${c.born}` : '');
  const rest = c.images.filter((m) => m !== c.portrait);
  const prose = c.body
    ? marked.parse(c.body, { async: false }) as string
    : `${p.summary ? `<p>${esc(p.summary)}</p>` : ''}${p.stories.map((s) => `<h3>${esc(s.title)}</h3><p>${esc(s.text)}${okUrl(s.source) ? ` <a class="src" href="${esc(s.source!)}" target="_blank" rel="noopener">Record</a>` : ''}</p>`).join('')}`;
  const quote = p.stories.slice().sort((a, b) => b.text.length - a.text.length)[0];
  const pull = quote ? (quote.text.match(/^[^.!?]{30,180}[.!?]/)?.[0] || quote.title) : '';
  const head = `<p class="kicker">${esc(c.relation || 'Chapter ' + (i + 1))}</p><h2>${esc(p.name)}</h2>${years ? `<p class="years">${esc(years)}</p>` : ''}`;
  const hero = big && c.portrait
    ? `<section class="pin"><div class="pin-img"><img src="${esc(c.portrait.url)}" alt="${esc(p.name)}" referrerpolicy="no-referrer" onerror="this.closest('.pin').classList.add('noimg')"></div><div class="pin-card reveal">${head}${c.portrait.caption ? `<p class="pin-cap">${esc(c.portrait.caption)}</p>` : ''}</div></section>`
    : `<header class="ch-head reveal">${c.portrait ? `<div class="face"><img src="${esc(c.portrait.url)}" alt="${esc(p.name)}" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></div>` : ''}<div>${head}</div></header>`;
  const map = c.places[0]
    ? `<aside class="map reveal"><p class="label">Places in ${esc(p.name.split(' ')[0])}’s life</p><iframe loading="lazy" title="Map" src="https://maps.google.com/maps?q=${encodeURIComponent(c.places[0].name)}&z=6&output=embed"></iframe><p class="places">${c.places.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join(' · ')}</p></aside>`
    : '';
  const timeline = c.timeline.length
    ? `<aside class="tl reveal"><p class="label">Timeline</p><ol>${c.timeline.map((t) => `<li><b>${esc(t.year)}</b><span>${esc(t.text)}</span></li>`).join('')}</ol></aside>`
    : '';
  const gallery = rest.length ? `<div class="gallery ${rest.length === 1 ? 'one' : ''}">${rest.slice(0, 9).map((m) => picture(m)).join('')}</div>` : '';
  return `<article class="chapter" id="c${i}">${hero}<div class="col">${big && c.portrait ? '' : ''}<div class="prose reveal ${i === 0 ? 'first' : ''}">${prose}</div>${pull && big ? `<blockquote class="pull reveal">“${esc(pull.replace(/^["“]|["”]$/g, ''))}”</blockquote>` : ''}${gallery}${map}${timeline}</div></article>`;
}

export function featureHtml({ profiles, people, written, person }: { profiles: Profile[]; people: Person[]; written: Map<string, string>; person?: string }) {
  const chapters = buildChapters(profiles, people, written);
  const isRecent = (c: Chapter) => (c.born !== undefined && c.born > RECENT) || (!c.story && !c.images.length && !c.p.stories.length);
  const sortKey = (c: Chapter) => c.born ?? 1950 + c.gen * 25; // unknown birth year: estimate from the generation
  const past = chapters.filter((c) => !isRecent(c) || person);
  const today = person ? [] : chapters.filter((c) => isRecent(c));
  // Deep past first; within the same quarter-century, the most interesting life first.
  past.sort((a, b) => Math.floor(sortKey(a) / 25) - Math.floor(sortKey(b) / 25) || b.score - a.score || sortKey(a) - sortKey(b));
  today.sort((a, b) => sortKey(a) - sortKey(b));
  const top = [...past].sort((a, b) => b.score - a.score).slice(0, Math.max(3, Math.ceil(past.length / 3)));

  const surname = (() => {
    const counts = new Map<string, number>();
    for (const c of chapters) {
      const w = c.p.name.split(/\s+/).filter((x) => /^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+$/.test(x));
      for (const x of w.slice(1)) counts.set(x, (counts.get(x) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'Family';
  })();
  const title = person ? person : `The ${surname} Family`;
  const oldest = past.find((c) => c.portrait) || past[0];
  const coverImg = oldest?.portrait;
  const years = chapters.map((c) => c.born).filter((y): y is number => !!y);
  const first = years.length ? Math.min(...years) : undefined;
  const gens = new Set(chapters.map((c) => c.gen)).size;
  const storyCount = chapters.reduce((n, c) => n + c.p.stories.length, 0);
  const star = top[0];
  const dek = person
    ? esc(chapters[0]?.p.summary || '')
    : `${first ? `From ${first} to today: ` : ''}${chapters.length} lives across ${gens} generation${gens === 1 ? '' : 's'}, recovered from the historical record${star?.p.summary ? ` — beginning with ${esc(star.p.name.split(' ')[0])}, ${esc(star.p.summary.replace(/^[^,;.]*?(was|is)\s+/i, '').slice(0, 140).replace(/[.;,]?$/, ''))}` : ''}.`;

  let era = '';
  const body = past
    .map((c, i) => {
      const e = c.born ? `${Math.floor(c.born / 100) * 100}s` : '';
      const divider = !person && e && e !== era ? `<section class="era reveal"><span>${e === '1900s' ? 'The twentieth century' : e === '1800s' ? 'The nineteenth century' : e === '1700s' ? 'The eighteenth century' : `The ${e}`}</span><b>${c.born}</b></section>` : '';
      if (e) era = e;
      return divider + chapterHtml(c, i, top.includes(c) || !!person);
    })
    .join('\n');
  const todayHtml = today.length
    ? `<section class="today"><p class="kicker">The story continues</p><h2>The family today</h2><div class="grid">${today
        .map((c) => `<div class="mini reveal">${c.portrait ? `<img src="${esc(c.portrait.url)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : `<span class="ini">${esc(c.p.name.split(' ').map((w) => w[0]).slice(0, 2).join(''))}</span>`}<b>${esc(c.p.name)}</b><span>${esc([c.relation, c.p.years].filter(Boolean).join(' · '))}</span>${c.p.summary ? `<p>${esc(c.p.summary.slice(0, 160))}</p>` : ''}</div>`)
        .join('')}</div></section>`
    : '';
  const cast = past.length > 2 ? `<nav class="cast reveal"><p class="label">In this story</p><ol>${past.map((c, i) => `<li><a href="#c${i}"><b>${esc(c.p.name)}</b><span>${esc(c.p.years || (c.born ? String(c.born) : ''))}</span></a></li>`).join('')}</ol></nav>` : '';

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — A Family History</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,500;0,700;0,900;1,500&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&family=Libre+Franklin:wght@400;600;700&display=swap" rel="stylesheet">
<style>
:root{--ink:#121212;--soft:#5a5a5a;--rule:#dcd6cc;--paper:#fbf8f2;--gold:#9b7432;--teal:#1d5b63;--night:#0f0d10}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font:400 19px/1.62 'Source Serif 4',Georgia,serif;-webkit-font-smoothing:antialiased}
a{color:var(--teal)}img{display:block;max-width:100%}
.bar{position:fixed;top:0;left:0;height:3px;width:0;background:var(--gold);z-index:9}
.label,.kicker{font:700 12px/1.3 'Libre Franklin',Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--gold);margin:0 0 8px}
/* cover */
.cover{position:relative;height:100vh;min-height:560px;overflow:hidden;background:var(--night);color:#fff;display:flex;align-items:flex-end}
.cover .bg{position:absolute;inset:0}.cover .bg img{width:100%;height:100%;object-fit:cover;filter:sepia(.35) contrast(1.05) brightness(.62);animation:zoom 24s ease-out both}
.cover::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.05) 30%,rgba(10,8,10,.9))}
.cover .in{position:relative;z-index:1;width:100%;max-width:980px;margin:0 auto;padding:0 24px 9vh}
.cover h1{font:900 clamp(44px,9vw,104px)/.98 'Playfair Display',Georgia,serif;margin:6px 0 18px;letter-spacing:-.01em}
.cover .dek{font:400 italic clamp(19px,2.6vw,26px)/1.45 'Source Serif 4',Georgia,serif;max-width:720px;color:#efe9df;margin:0}
.cover .by{font:600 13px 'Libre Franklin',Arial,sans-serif;letter-spacing:.06em;color:#cfc6b6;margin-top:22px}
.cover .cue{position:absolute;bottom:18px;left:50%;transform:translateX(-50%);z-index:1;font:600 11px 'Libre Franklin',sans-serif;letter-spacing:.2em;color:#cfc6b6;text-transform:uppercase;animation:bob 2.4s ease-in-out infinite}
.cover.plain{background:radial-gradient(circle at 30% 20%,#2b1e38,#0f0d10 70%)}
.stats{display:flex;justify-content:center;gap:clamp(18px,6vw,70px);padding:34px 20px;border-bottom:1px solid var(--rule);text-align:center;flex-wrap:wrap}
.stats b{display:block;font:700 clamp(30px,5vw,44px)/1 'Playfair Display',serif}.stats span{font:600 11px 'Libre Franklin',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--soft)}
.col{max-width:680px;margin:0 auto;padding:0 22px}
.cast{max-width:980px;margin:48px auto 10px;padding:0 22px}.cast ol{list-style:none;margin:0;padding:0;display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:8px}
.cast li{scroll-snap-align:start;flex:0 0 auto}.cast a{display:block;text-decoration:none;color:var(--ink);border-top:2px solid var(--ink);padding:8px 14px 0 0;min-width:150px}.cast b{display:block;font:700 15px/1.25 'Libre Franklin',sans-serif}.cast span{font-size:14px;color:var(--soft)}
/* era dividers */
.era{text-align:center;padding:90px 20px 30px}.era span{display:block;font:700 12px 'Libre Franklin',sans-serif;letter-spacing:.24em;text-transform:uppercase;color:var(--gold)}
.era b{display:block;font:900 clamp(80px,18vw,190px)/1 'Playfair Display',serif;color:transparent;-webkit-text-stroke:1.5px var(--ink);opacity:.85}
/* chapters */
.chapter{padding:30px 0 40px}
.pin{position:relative;height:185vh}
.pin-img{position:sticky;top:0;height:100vh;overflow:hidden;background:var(--night)}
.pin-img img{width:100%;height:100%;object-fit:cover;filter:sepia(.3) brightness(.78);transform:scale(1.08);transition:transform 1.2s ease-out}
.pin.on .pin-img img{transform:scale(1)}
.pin-card{position:absolute;top:66vh;left:18px;right:18px;margin:0 auto;max-width:620px;background:rgba(251,248,242,.96);padding:28px 30px;box-shadow:0 20px 60px rgba(0,0,0,.35);z-index:1}
.pin.noimg{height:auto}.pin.noimg .pin-img{display:none}.pin.noimg .pin-card{position:relative;top:0;left:0;right:0;margin:20px 18px;box-shadow:none}
.pin-cap{font:400 14px/1.4 'Libre Franklin',sans-serif;color:var(--soft);margin:12px 0 0}
.chapter h2{font:700 clamp(34px,6vw,54px)/1.05 'Playfair Display',serif;margin:0}
.years{font:italic 400 20px 'Source Serif 4',serif;color:var(--soft);margin:6px 0 0}
.ch-head{max-width:680px;margin:0 auto 18px;padding:0 22px;display:flex;gap:20px;align-items:center}
.ch-head .face{flex:0 0 112px;height:140px;overflow:hidden;border-radius:2px;box-shadow:0 6px 20px rgba(0,0,0,.18)}.ch-head .face img{width:100%;height:100%;object-fit:cover;filter:sepia(.25)}
.prose{margin-top:28px}.prose p{margin:0 0 1.1em}.prose h2,.prose h3{font:700 22px/1.3 'Playfair Display',serif;margin:1.6em 0 .5em}
.prose.first>p:first-of-type::first-letter,.chapter .prose>p:first-of-type::first-letter{float:left;font:900 5.1em/.82 'Playfair Display',serif;padding:.06em .1em 0 0;color:var(--ink)}
.prose ul{padding-left:1.1em}.src{font:600 13px 'Libre Franklin',sans-serif}
.pull{margin:46px -10px;padding:22px 0;border-top:2px solid var(--ink);border-bottom:1px solid var(--rule);font:500 italic clamp(25px,4vw,34px)/1.3 'Playfair Display',serif;color:var(--ink)}
.gallery{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin:34px 0}.gallery.one{grid-template-columns:1fr}
.gallery figure{margin:0}.gallery figure:first-child:not(:only-child){grid-column:1/-1}
.gallery img{width:100%;aspect-ratio:4/3;object-fit:cover;background:#eee}.gallery figure:first-child img{aspect-ratio:16/10}
figcaption{font:400 13.5px/1.4 'Libre Franklin',sans-serif;color:var(--soft);margin-top:7px}
.map{margin:34px 0;border-top:1px solid var(--rule);padding-top:16px}.map iframe{width:100%;height:300px;border:0;filter:sepia(.35) saturate(.8)}
.places{font:600 14px/1.6 'Libre Franklin',sans-serif;margin:10px 0 0}.places a{text-decoration:none}
.tl{margin:34px 0;border-top:1px solid var(--rule);padding-top:16px}.tl ol{list-style:none;margin:0;padding:0 0 0 18px;border-left:2px solid var(--gold)}
.tl li{position:relative;margin:0 0 14px;font:400 16px/1.45 'Libre Franklin',sans-serif}.tl li::before{content:"";position:absolute;left:-25px;top:6px;width:10px;height:10px;border-radius:50%;background:var(--paper);border:2px solid var(--gold)}
.tl b{display:block;font:700 15px 'Libre Franklin',sans-serif;color:var(--gold)}
/* family today */
.today{background:#efe9df;margin-top:60px;padding:70px 22px 80px}.today>*{max-width:980px;margin-left:auto;margin-right:auto}
.today h2{font:700 clamp(32px,5vw,48px)/1.1 'Playfair Display',serif;margin:0 auto 30px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:22px}
.mini{background:var(--paper);padding:16px}.mini img,.mini .ini{width:64px;height:64px;border-radius:50%;object-fit:cover;margin-bottom:10px}
.mini .ini{display:flex;align-items:center;justify-content:center;background:var(--ink);color:#fff;font:700 20px 'Playfair Display',serif}
.mini b{display:block;font:700 17px/1.25 'Libre Franklin',sans-serif}.mini span{display:block;font-size:14px;color:var(--soft)}.mini p{font-size:15px;line-height:1.45;margin:8px 0 0}
footer{text-align:center;padding:50px 20px 70px;font:400 13px 'Libre Franklin',sans-serif;color:var(--soft)}
/* motion */
.reveal{opacity:0;transform:translateY(28px);transition:opacity .9s ease,transform .9s cubic-bezier(.2,.7,.2,1)}.reveal.on{opacity:1;transform:none}
@keyframes zoom{from{transform:scale(1.14)}to{transform:scale(1)}}@keyframes bob{50%{transform:translate(-50%,6px)}}
@media (prefers-reduced-motion:reduce){.reveal{opacity:1;transform:none;transition:none}.cover .bg img,.cue{animation:none}.pin-img img{transform:none}}
@media (min-width:900px){.pin-card{right:auto;left:max(40px,calc(50% - 470px));width:620px}}
@media print{body{font-size:12pt;background:#fff}.bar,.cue,.map iframe,.cast{display:none}.reveal{opacity:1;transform:none}
.cover{height:auto;min-height:0;page-break-after:always;padding-top:40vh}.cover .bg img{animation:none}
.pin{height:auto}.pin-img{position:relative;height:60vh}.pin-card{position:relative;top:0;left:0;right:0;margin:-80px auto 0;box-shadow:none}
.chapter{page-break-before:always}.era{padding:30px 0 0}}
</style></head><body>
<div class="bar" id="bar"></div>
<header class="cover ${coverImg ? '' : 'plain'}">${coverImg ? `<div class="bg"><img src="${esc(coverImg.url)}" alt="" referrerpolicy="no-referrer" onerror="this.closest('.cover').classList.add('plain');this.remove()"></div>` : ''}
<div class="in"><p class="kicker" style="color:#d4b06a">${person ? 'A life story' : 'A family history'}</p><h1>${esc(title)}</h1><p class="dek">${dek}</p>
<p class="by">Researched from the historical record · GetYourHistory.com · ${esc(new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }))}</p></div>
<span class="cue">Scroll ↓</span></header>
${person ? '' : `<div class="stats"><div><b>${chapters.length}</b><span>People</span></div><div><b>${gens}</b><span>Generations</span></div>${first ? `<div><b>${first}</b><span>Earliest record</span></div>` : ''}<div><b>${storyCount}</b><span>Stories</span></div></div>`}
${cast}
${body}
${todayHtml}
<footer>Compiled from public historical records by GetYourHistory.com. Every story links to its sources.</footer>
<script>
(function(){var io='IntersectionObserver' in window?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('on');io.unobserve(e.target)}})},{threshold:0,rootMargin:'0px 0px -8% 0px'}):null;
document.querySelectorAll('.reveal,.pin').forEach(function(el){io?io.observe(el):el.classList.add('on')});
var bar=document.getElementById('bar');addEventListener('scroll',function(){var h=document.documentElement;bar.style.width=(100*h.scrollTop/Math.max(1,h.scrollHeight-h.clientHeight))+'%'},{passive:true});
addEventListener('beforeprint',function(){document.querySelectorAll('.reveal').forEach(function(el){el.classList.add('on')})});})();
</script></body></html>`;
}
