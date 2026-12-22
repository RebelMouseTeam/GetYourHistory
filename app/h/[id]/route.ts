import { siteUrlFrom } from '@/lib/config';
import { featureHtml } from '@/lib/feature';
import { familyData } from '@/lib/history';
import { imgProxy, protectImages } from '@/lib/protect';
import { countShareView, getConversationById, getShare } from '@/lib/store';
import { isLiving } from '@/lib/types';

// A family's shared history, as invited relatives see it: the whole feature, photos served only here,
// and a clear way in to start their own family tree (the invite loop).

const esc = (t = '') => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function notFound() {
  return new Response(
    `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pastworthy</title><body style="font:18px Georgia,serif;text-align:center;padding:18vh 24px;color:#121212"><h1 style="font-size:28px">This family history isn’t available.</h1><p>The link may have been mistyped or turned off.</p><p><a href="/" style="display:inline-block;margin-top:18px;padding:14px 22px;background:#121212;color:#fff;text-decoration:none;font:700 15px Arial,sans-serif;border-radius:3px">Start your own family history</a></p></body>`,
    { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const share = await getShare(id);
  const conv = share ? await getConversationById(share.conversation_id) : null;
  if (!share || !conv) return notFound();
  void countShareView(share.id).catch(() => {});

  const site = siteUrlFrom(req);
  const all = familyData(conv.messages);
  const written = all.written;
  // Living relatives are left out of shared pages unless the family chose to include them.
  const hide = share.include_living ? new Set<string>() : new Set(all.people.filter((p) => isLiving(p)).map((p) => p.name.toLowerCase()));
  // …and their names are taken out of other people's "Father of …" lines.
  const hidden = all.people.filter((p) => hide.has(p.name.toLowerCase())).map((p) => p.name);
  const redact = (t?: string) => (t ? hidden.reduce((x, n) => x.split(n).join('a living relative'), t) : t);
  const people = all.people.filter((p) => !hide.has(p.name.toLowerCase())).map((p) => ({ ...p, relation: redact(p.relation), details: redact(p.details) }));
  const profiles = all.profiles.filter((p) => !hide.has(p.name.toLowerCase()) && (share.include_living || !isLiving({ years: p.years, generation: -1 }))).map((p) => ({ ...p, relation: redact(p.relation) }));
  const title = share.title || 'A family history';
  let html = protectImages(featureHtml({ profiles, people, written, owned: true, actions: false }));
  const start = `/?from=${encodeURIComponent(share.id)}`;

  const meta = `<meta name="robots" content="noindex,nofollow">
<meta property="og:title" content="${esc(title)} — a family history">
<meta property="og:description" content="${esc(`${people.length} lives recovered from the historical record. You’ve been invited to read their stories.`)}">
${share.cover ? `<meta property="og:image" content="${esc(site + imgProxy(share.cover))}">` : ''}
<meta name="twitter:card" content="summary_large_image">`;

  const css = `<style>
body{padding-top:52px}.bar{top:52px}
.gyh-nav{position:fixed;top:0;left:0;right:0;height:52px;z-index:20;background:#261D2D;color:#FAF5EC;display:flex;align-items:center;justify-content:space-between;padding:0 14px;font:600 14px 'DM Sans',Arial,sans-serif}
.gyh-nav a{color:#fff;text-decoration:none}.gyh-nav .mark{font:600 20px 'Fraunces',Georgia,serif;letter-spacing:-.02em}.gyh-nav .mark i{font-style:normal}
.gyh-nav .go{background:#8A2340;color:#FAF5EC;padding:9px 13px;border-radius:3px;font-size:13px;white-space:nowrap}
.pin-img{top:52px;height:calc(100vh - 52px)}
.gyh-invite{background:#EFE6D6;border-bottom:1px solid #D1C4B2;padding:14px 20px;text-align:center;font:400 15px/1.45 'DM Sans',Arial,sans-serif;color:#54445E}
.gyh-invite b{color:#261D2D}
.gyh-tree{background:#261D2D;color:#FAF5EC;padding:44px 20px 52px}
.gyh-tree>*{max-width:640px;margin-left:auto;margin-right:auto}
.gyh-tree p.k{font:500 13px 'IBM Plex Mono',monospace;letter-spacing:.06em;text-transform:uppercase;color:#C4526B;margin-bottom:8px}
.gyh-tree h2{font:600 30px/1.15 'Fraunces',Georgia,serif;margin-top:0;margin-bottom:8px}
.gyh-tree h3{font:500 12px 'IBM Plex Mono',monospace;letter-spacing:.1em;text-transform:uppercase;color:#D1C4B2;margin-top:26px;margin-bottom:8px;border-top:1px solid #54445E;padding-top:14px}
.gyh-tree ul{list-style:none;padding:0;margin-top:0;margin-bottom:0;display:grid;gap:8px}
.gyh-tree li{border:1px solid #54445E;border-radius:6px;padding:10px 12px;font:400 16px/1.35 'DM Sans',Arial,sans-serif}
.gyh-tree li i{font-style:normal;color:#D1C4B2;font-size:14px}.gyh-tree li span{display:block;color:#D1C4B2;font-size:14px}
.gyh-tree a.go{display:block;margin-top:28px;background:#8A2340;color:#FAF5EC;text-align:center;padding:15px;border-radius:3px;font:600 16px 'DM Sans',sans-serif;text-decoration:none}
.gyh-invite a{color:#8A2340;font-weight:600}
.gyh-cta{background:#261D2D;color:#FAF5EC;text-align:center;padding:64px 22px 72px}
.gyh-cta p.k{font:500 13px 'IBM Plex Mono',monospace;letter-spacing:.06em;text-transform:uppercase;color:#C4526B;margin:0 0 12px}
.gyh-cta h2{font:600 clamp(30px,6vw,44px)/1.1 'Fraunces',Georgia,serif;margin:0 auto 14px;max-width:620px}
.gyh-cta p{font:400 18px/1.5 'Fraunces',Georgia,serif;color:#D1C4B2;max-width:520px;margin:0 auto 26px}
.gyh-cta a{display:block;max-width:420px;margin:0 auto 10px;padding:16px 20px;border-radius:3px;font:600 16px 'DM Sans',sans-serif;text-decoration:none}
.gyh-cta a.main{background:#8A2340;color:#FAF5EC}.gyh-cta a.alt{border:1px solid #7E6596;color:#FAF5EC}
.gyh-sticky{position:fixed;left:0;right:0;bottom:0;z-index:20;background:rgba(38,29,45,.97);color:#FAF5EC;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px calc(10px + env(safe-area-inset-bottom));font:400 14px/1.3 'DM Sans',sans-serif;transform:translateY(110%);transition:transform .4s}
.gyh-sticky.on{transform:none}.gyh-sticky a{background:#8A2340;color:#FAF5EC;text-decoration:none;font-weight:700;padding:10px 14px;border-radius:3px;white-space:nowrap}
img{-webkit-user-drag:none;user-select:none;-webkit-touch-callout:none}
@media print{body>*{display:none!important}body::before{content:"This family history is available at pastworthy.com";display:block;font:20px Georgia,serif;padding:40px}}
</style>`;

  // The tree itself, oldest generation first, so an invited relative sees who is in it before reading the stories.
  const label = (g: number) => (g === 0 ? 'Where the tree starts' : g === -1 ? 'Parents' : g === -2 ? 'Grandparents' : g < -2 ? `${'Great-'.repeat(-g - 2)}grandparents` : g === 1 ? 'Children' : g === 2 ? 'Grandchildren' : 'Younger generations');
  const gens = [...new Set(people.map((p) => p.generation ?? 0))].sort((a, b) => a - b);
  const tree = `<section class="gyh-tree" id="tree"><p class="k">The family tree</p><h2>${people.length} people, ${gens.length} generations</h2>${gens
    .map((g) => `<h3>${label(g)}</h3><ul>${people.filter((p) => (p.generation ?? 0) === g).map((p) => `<li><b>${esc(p.name)}</b>${p.years ? ` <i>${esc(p.years)}</i>` : ''}${p.relation ? `<span>${esc(p.relation)}</span>` : ''}</li>`).join('')}</ul>`)
    .join('')}<a class="go" href="${start}">Add to this family or start your own</a></section>`;

  const nav = `<nav class="gyh-nav"><a class="mark" href="/">Pastworthy</a><a class="go" href="${start}">Start your family tree</a></nav>
<div class="gyh-invite">You’ve been invited to read <b>${esc(title)}</b> history — recovered from the historical record by Pastworthy. <a href="#tree">See the family tree ↓</a></div>`;

  const cta = `<section class="gyh-cta"><p class="k">Your turn</p><h2>Every family has stories like these</h2>
<p>Start with one name — a parent or grandparent. We search the records, find your relatives and write their stories. Your first 20 people are free.</p>
<a class="main" href="${start}">Start your own family tree — free</a><a class="alt" href="${start}">Find more people in this family</a><a class="alt" href="/pricing">See what you can get</a></section>
<div class="gyh-sticky" id="gyh-sticky"><span>Find the stories in <b>your</b> family</span><a href="${start}">Start free</a></div>
<script>(function(){var s=document.getElementById('gyh-sticky');addEventListener('scroll',function(){s.classList.toggle('on',scrollY>innerHeight*1.2)},{passive:true});document.addEventListener('contextmenu',function(e){if(e.target.tagName==='IMG')e.preventDefault()});})();</script>`;

  html = html
    .replace('</head>', `${meta}${css}</head>`)
    .replace(/<body>/, `<body>${nav}`)
    .replace(/<footer>/, `${tree}${cta}<footer>`);
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } });
}
