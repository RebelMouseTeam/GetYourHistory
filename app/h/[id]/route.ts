import { siteUrlFrom } from '@/lib/config';
import { featureHtml } from '@/lib/feature';
import { familyData } from '@/lib/history';
import { imgProxy, protectImages } from '@/lib/protect';
import { countShareView, getConversationById, getShare } from '@/lib/store';

// A family's shared history, as invited relatives see it: the whole feature, photos served only here,
// and a clear way in to start their own family tree (the invite loop).

const esc = (t = '') => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function notFound() {
  return new Response(
    `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GetYourHistory</title><body style="font:18px Georgia,serif;text-align:center;padding:18vh 24px;color:#121212"><h1 style="font-size:28px">This family history isn’t available.</h1><p>The link may have been mistyped or turned off.</p><p><a href="/" style="display:inline-block;margin-top:18px;padding:14px 22px;background:#121212;color:#fff;text-decoration:none;font:700 15px Arial,sans-serif;border-radius:3px">Start your own family history</a></p></body>`,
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
  const { profiles, people, written } = familyData(conv.messages);
  const title = share.title || 'A family history';
  let html = protectImages(featureHtml({ profiles, people, written, owned: true }));
  const start = `/?from=${encodeURIComponent(share.id)}`;

  const meta = `<meta name="robots" content="noindex,nofollow">
<meta property="og:title" content="${esc(title)} — a family history">
<meta property="og:description" content="${esc(`${people.length} lives recovered from the historical record. You’ve been invited to read their stories.`)}">
${share.cover ? `<meta property="og:image" content="${esc(site + imgProxy(share.cover))}">` : ''}
<meta name="twitter:card" content="summary_large_image">`;

  const css = `<style>
body{padding-top:52px}.bar{top:52px}
.gyh-nav{position:fixed;top:0;left:0;right:0;height:52px;z-index:20;background:#121212;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 14px;font:700 13px 'Libre Franklin',Arial,sans-serif}
.gyh-nav a{color:#fff;text-decoration:none}.gyh-nav .mark{letter-spacing:.22em;font-size:12px}.gyh-nav .mark i{font-style:normal;color:#d4b06a}
.gyh-nav .go{background:#d4b06a;color:#121212;padding:9px 13px;border-radius:3px;font-size:13px;white-space:nowrap}
.pin-img{top:52px;height:calc(100vh - 52px)}
.gyh-invite{background:#f7f5f0;border-bottom:1px solid #e2e2e2;padding:14px 20px;text-align:center;font:400 15px/1.45 'Libre Franklin',Arial,sans-serif;color:#363636}
.gyh-invite b{color:#121212}
.gyh-cta{background:#121212;color:#fff;text-align:center;padding:64px 22px 72px}
.gyh-cta p.k{font:700 11.5px 'Libre Franklin',sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#d4b06a;margin:0 0 12px}
.gyh-cta h2{font:700 clamp(30px,6vw,44px)/1.1 'Source Serif 4',Georgia,serif;margin:0 auto 14px;max-width:620px}
.gyh-cta p{font:400 18px/1.5 'Source Serif 4',Georgia,serif;color:#ddd;max-width:520px;margin:0 auto 26px}
.gyh-cta a{display:block;max-width:420px;margin:0 auto 10px;padding:16px 20px;border-radius:3px;font:700 15px 'Libre Franklin',sans-serif;text-decoration:none}
.gyh-cta a.main{background:#d4b06a;color:#121212}.gyh-cta a.alt{border:1px solid #555;color:#fff}
.gyh-sticky{position:fixed;left:0;right:0;bottom:0;z-index:20;background:rgba(18,18,18,.96);color:#fff;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px calc(10px + env(safe-area-inset-bottom));font:400 14px/1.3 'Libre Franklin',sans-serif;transform:translateY(110%);transition:transform .4s}
.gyh-sticky.on{transform:none}.gyh-sticky a{background:#d4b06a;color:#121212;text-decoration:none;font-weight:700;padding:10px 14px;border-radius:3px;white-space:nowrap}
img{-webkit-user-drag:none;user-select:none;-webkit-touch-callout:none}
@media print{body>*{display:none!important}body::before{content:"This family history is available at getyourhistory.com";display:block;font:20px Georgia,serif;padding:40px}}
</style>`;

  const nav = `<nav class="gyh-nav"><a class="mark" href="/">GET YOUR <i>HISTORY</i></a><a class="go" href="${start}">Start your family tree</a></nav>
<div class="gyh-invite">You’ve been invited to read <b>${esc(title)}</b> history — recovered from the historical record by GetYourHistory.</div>`;

  const cta = `<section class="gyh-cta"><p class="k">Your turn</p><h2>Every family has stories like these</h2>
<p>Start with one name — a parent or grandparent. We search the records, find your relatives and write their stories. Your first 20 people are free.</p>
<a class="main" href="${start}">Start your own family tree — free</a><a class="alt" href="${start}">Find more people in this family</a><a class="alt" href="/pricing">See what you can get</a></section>
<div class="gyh-sticky" id="gyh-sticky"><span>Find the stories in <b>your</b> family</span><a href="${start}">Start free</a></div>
<script>(function(){var s=document.getElementById('gyh-sticky');addEventListener('scroll',function(){s.classList.toggle('on',scrollY>innerHeight*1.2)},{passive:true});document.addEventListener('contextmenu',function(e){if(e.target.tagName==='IMG')e.preventDefault()});})();</script>`;

  html = html
    .replace('</head>', `${meta}${css}</head>`)
    .replace(/<body>/, `<body>${nav}`)
    .replace(/<footer>/, `${cta}<footer>`);
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } });
}
