import { after, NextResponse } from 'next/server';
import { accountByVisitor } from '@/lib/accounts';
import { featureHtml } from '@/lib/feature';
import { VILLAINS, villainProfiles } from '@/lib/films';
import { VIDEO_EMAIL } from '@/lib/free';
import { familyData } from '@/lib/history';
import { type Attachment, mailReady, sendMail } from '@/lib/mail';
import { htmlToPdf } from '@/lib/pdf';
import { addVideoRequest, getConversation, lastVideoRequest, newId, setVideoRequest } from '@/lib/store';
import { visitorId } from '@/lib/visitor';

export const maxDuration = 300;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const safe = (s: string) => s.replace(/[^A-Za-z0-9 ._-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const ONE_MAX = 6 * 1024 * 1024; // one picture
const ALL_MAX = 22 * 1024 * 1024; // every attachment together (email has a size limit)
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/tiff': 'tif', 'image/avif': 'avif' };

async function fetchPicture(url: string): Promise<{ data: Buffer; ext: string } | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Pastworthy/1.0; +https://www.pastworthy.com)' }, redirect: 'follow' });
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!r.ok || !EXT[type]) return null;
    const data = Buffer.from(await r.arrayBuffer());
    return data.length > 500 && data.length <= ONE_MAX ? { data, ext: EXT[type] } : null;
  } catch {
    return null;
  }
}

/** Has this family asked for their film? */
export async function GET(req: Request) {
  const vid = await visitorId();
  const conv = await getConversation(new URL(req.url).searchParams.get('c') || '', vid);
  if (!conv) return NextResponse.json({ request: null });
  const r = await lastVideoRequest(conv.id);
  return NextResponse.json({ request: r ? { at: r.created_at, email: r.email, status: r.status, person: r.person || null } : null });
}

/** "Make my film": { conversationId, name, email, person? }. The team is emailed the full history as a PDF and every picture. */
export async function POST(req: Request) {
  const vid = await visitorId();
  const b = await req.json().catch(() => ({}));
  const conv = b.conversationId ? await getConversation(String(b.conversationId), vid) : null;
  if (!conv) return NextResponse.json({ error: 'Family not found.' }, { status: 404 });
  const acct = await accountByVisitor(vid).catch(() => null);
  const name = String(b.name || acct?.display_name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const email = String(b.email || acct?.email || '').trim().toLowerCase().slice(0, 200);
  // Three kinds of film: the whole family, one person, or the family's villains.
  const villains = b.kind === VILLAINS;
  const person = villains ? VILLAINS : typeof b.person === 'string' && b.person.trim() ? b.person.trim().slice(0, 120) : null;
  if (name.length < 2) return NextResponse.json({ error: 'Please tell us your name.' }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ error: 'Please give an email address we can reach you at.' }, { status: 400 });
  if (!mailReady()) return NextResponse.json({ error: 'We couldn’t send your request from here. Please try again later.' }, { status: 503 });

  // A second tap within a few minutes doesn't send the team the same email twice.
  const last = await lastVideoRequest(conv.id);
  if (last && last.status !== 'failed' && (last.person || null) === person && Date.now() - Date.parse(last.created_at) < 10 * 60_000) return NextResponse.json({ ok: true, email: last.email, already: true });

  const all = familyData(conv.messages);
  const profiles = villains ? villainProfiles(all.profiles) : person ? all.profiles.filter((p) => p.name === person) : all.profiles;
  if (!profiles.length) return NextResponse.json({ error: villains ? 'We haven’t found any villains in this family yet.' : 'There are no stories to make a film from yet.' }, { status: 400 });
  const id = newId(9);
  await addVideoRequest({ id, conversation_id: conv.id, visitor_id: vid, name, email, person, status: 'new', created_at: new Date().toISOString() });

  // The PDF and the pictures take a while to gather: the family gets their answer now, and the email goes out behind it.
  after(async () => {
    const notes: string[] = [];
    const attachments: Attachment[] = [];
    let budget = ALL_MAX;
    const title = villains ? `${conv.title || 'Family'} - Villains` : person ? `${person} - Life Story` : `${conv.title || 'Family'} - Family History`;
    try {
      const pdf = await htmlToPdf(featureHtml({ profiles, people: all.people, written: all.written, person: villains ? undefined : person || undefined, owned: true }));
      if (pdf.length <= budget) {
        attachments.push({ filename: `${safe(title) || 'Family History'}.pdf`, content: Buffer.from(pdf).toString('base64') });
        budget -= pdf.length;
      } else notes.push(`The PDF was too large to attach (${Math.round(pdf.length / 1048576)} MB).`);
    } catch (e) {
      console.error('video request: pdf failed', e);
      notes.push('The PDF could not be made.');
    }
    // Every picture in the family's history, once each, in the order the people appear.
    const seen = new Set<string>();
    const pics = profiles.flatMap((p) => (p.media || []).filter((m) => /^https:\/\//.test(m.url) && !seen.has(m.url) && (seen.add(m.url), true)).map((m) => ({ ...m, who: p.name })));
    const got: (Awaited<ReturnType<typeof fetchPicture>> | null)[] = [];
    for (let i = 0; i < pics.length; i += 6) got.push(...(await Promise.all(pics.slice(i, i + 6).map((m) => fetchPicture(m.url)))));
    const lines = pics.map((m, i) => {
      const g = got[i];
      let state = 'NOT attached (could not be downloaded)';
      if (g && g.data.length <= budget) {
        const file = `${String(i + 1).padStart(2, '0')} ${safe(m.who)} - ${safe(m.kind || 'picture')}.${g.ext}`;
        attachments.push({ filename: file, content: g.data.toString('base64') });
        budget -= g.data.length;
        state = `attached as "${file}"`;
      } else if (g) state = 'NOT attached (no room left in the email)';
      return { ...m, n: i + 1, state };
    });
    const attached = lines.filter((l) => l.state.startsWith('attached')).length;
    const stories = profiles.reduce((n, p) => n + p.stories.length, 0);
    const head = [
      `Video requested for: ${name} <${email}>`,
      `Name: ${name}`,
      `Email: ${email}`,
      acct?.email && acct.email !== email ? `Signed-in account: ${acct.email}` : '',
      `Family: ${conv.title || 'untitled'} (${conv.id})`,
      villains ? `Film: THE VILLAINS of the family (${profiles.map((p) => p.name).join(', ')})` : person ? `Film of one person: ${person}` : 'Film of the whole family',
      villains ? `Stories to use: ${profiles.flatMap((p) => p.stories.map((s) => `${p.name}: ${s.title}`)).join(' | ')}` : '',
      `${profiles.length} people with stories, ${stories} stories, ${pics.length} pictures (${attached} attached)`,
      `Requested: ${new Date().toUTCString()}`,
      ...notes,
    ].filter(Boolean);
    const text = `${head.join('\n')}\n\nPictures:\n${lines.map((l) => `${l.n}. ${l.who}${l.caption ? ` — ${l.caption}` : ''} [${l.kind}] ${l.state}\n   ${l.url}`).join('\n') || 'None.'}\n`;
    const html = `<div style="font-family:Georgia,serif;color:#261D2D;max-width:640px;font-size:16px;line-height:24px"><h2 style="margin:0 0 12px">Pastworthy video request</h2><p style="font-size:18px"><strong>For:</strong> ${esc(name)} &lt;<a href="mailto:${esc(email)}">${esc(email)}</a>&gt;</p>${head.slice(3).map((h) => `<p style="margin:4px 0">${esc(h)}</p>`).join('')}<h3 style="margin:22px 0 8px">Pictures</h3><ol style="padding-left:22px;font-size:14px;line-height:20px">${lines.map((l) => `<li style="margin-bottom:8px"><strong>${esc(l.who)}</strong>${l.caption ? ` — ${esc(l.caption)}` : ''} <em>[${esc(l.kind || '')}]</em><br>${esc(l.state)}<br><a href="${esc(l.url)}">${esc(l.url.slice(0, 110))}</a></li>`).join('') || '<li>None.</li>'}</ol></div>`;
    try {
      await sendMail(VIDEO_EMAIL, 'Pastworthy video request', text, html, { attachments, replyTo: email });
      await setVideoRequest(id, 'sent', `${attachments.length} attachments. ${notes.join(' ')}`);
    } catch (e) {
      console.error('video request: mail failed', e);
      // Too big or refused: send the request without the files rather than lose it.
      try {
        await sendMail(VIDEO_EMAIL, 'Pastworthy video request', `The attachments could not be sent with this request.\n\n${text}`, `<p><strong>The attachments could not be sent with this request.</strong></p>${html}`, { replyTo: email });
        await setVideoRequest(id, 'sent', `Sent without attachments: ${String(e).slice(0, 300)}`);
      } catch (e2) {
        await setVideoRequest(id, 'failed', String(e2).slice(0, 500));
      }
    }
  });
  return NextResponse.json({ ok: true, email });
}
