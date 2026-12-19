import { featureHtml } from '@/lib/feature';
import { familyData } from '@/lib/history';
import { htmlToPdf } from '@/lib/pdf';
import { owns } from '@/lib/products';
import { getConversation } from '@/lib/store';
import { visitorId } from '@/lib/visitor';

export const maxDuration = 60;

/** The family history (or one person's story) as a PDF, for families who bought it. ?c=<family>&p=<person> */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const vid = await visitorId();
  const conv = await getConversation(q.get('c') || '', vid);
  if (!conv) return new Response('Not found', { status: 404 });
  const person = q.get('p') || undefined;
  if (!owns(conv.purchases, person ? 'doc_person' : 'doc_full', person)) return new Response('Buy the document to download it.', { status: 402 });
  const { profiles, people, written } = familyData(conv.messages);
  const html = featureHtml({ profiles: person ? profiles.filter((p) => p.name === person) : profiles, people, written, person, owned: true });
  try {
    const pdf = await htmlToPdf(html);
    const name = (person ? `${person} - Life Story` : `${conv.title || 'Family'} - Family History`).replace(/[^A-Za-z0-9 ._-]/g, '').trim().slice(0, 80) || 'Family History';
    return new Response(new Uint8Array(pdf), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}.pdf"`, 'Cache-Control': 'private, no-store' },
    });
  } catch (e) {
    console.error('pdf failed', e);
    return new Response('The PDF could not be made right now. Please try again.', { status: 500 });
  }
}
