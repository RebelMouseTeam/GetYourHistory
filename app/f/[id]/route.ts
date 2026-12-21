import { featureHtml } from '@/lib/feature';
import { familyData } from '@/lib/history';
import { owns, price } from '@/lib/products';
import { protectImages } from '@/lib/protect';
import { getConversation } from '@/lib/store';
import { visitorId } from '@/lib/visitor';

export const dynamic = 'force-dynamic';

// A family's history for its owner: built straight from what's saved (stories, photos, places),
// so it opens instantly — no research, no AI. Bought → the whole thing; otherwise the preview.

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const vid = await visitorId();
  const conv = await getConversation(id, vid);
  if (!conv) return Response.redirect(new URL('/account', _req.url), 302);
  const owned = owns(conv.purchases, 'doc_full');
  const { profiles, people, written } = familyData(conv.messages);
  let html = protectImages(featureHtml({ profiles, people, written, owned, price: price('doc_full') }));
  html = html
    .replace(`onclick="parent.postMessage({gyh:'buy'},'*')"`, `onclick="location.href='/?c=${id}&buy=doc_full'"`)
    .replace(`onclick="parent.postMessage({gyh:'film'},'*')"`, `onclick="location.href='/?c=${id}&open=video'"`)
    .replace(`onclick="parent.postMessage({gyh:'choose',kind:'film'},'*')"`, `onclick="location.href='/?c=${id}&open=choose-film'"`)
    .replace(`onclick="parent.postMessage({gyh:'choose',kind:'docs'},'*')"`, `onclick="location.href='/?c=${id}&open=choose-docs'"`)
    .replace(`onclick="parent.postMessage({gyh:'save'},'*')"`, `onclick="location.href='/account'"`);
  const bar = `<style>
body{padding-top:52px}.bar{top:52px}.pin-img{top:52px;height:calc(100vh - 52px)}
.gyh-top{position:fixed;top:0;left:0;right:0;height:52px;z-index:20;background:#261D2D;display:flex;align-items:center;gap:8px;padding:0 10px;font:600 14px 'DM Sans',Arial,sans-serif}
.gyh-top a{color:#fff;text-decoration:none;padding:8px 10px;border-radius:3px;white-space:nowrap}
.gyh-top .home{color:#D1C4B2}.gyh-top .sp{flex:1}.gyh-top .pdf{background:#8A2340;color:#FAF5EC}.gyh-top .ln{border:1px solid #7E6596}
@media print{.gyh-top{display:none}body{padding-top:0}}
</style>
<nav class="gyh-top"><a class="home" href="/account">← Home</a><span class="sp"></span>${owned ? `<a class="pdf" href="/api/pdf?c=${id}">⬇ PDF</a>` : ''}<a class="ln" href="/?c=${id}&open=share">Share</a><a class="ln" href="/?c=${id}">Keep searching</a></nav>`;
  html = html.replace('</head>', '<meta name="robots" content="noindex"></head>').replace(/<body>/, `<body>${bar}`);
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } });
}
