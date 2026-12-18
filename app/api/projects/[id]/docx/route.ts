import { getEntitlements, getProject } from '@/lib/store';
import { buildChronicleDocx } from '@/lib/docx';

export const maxDuration = 60;

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const p = await getProject(id);
  if (!p?.story) return new Response('Not found', { status: 404 });
  const ent = await getEntitlements(id);
  if (!ent.doc) return new Response('Purchase the chronicle to download it.', { status: 402 });
  const buf = await buildChronicleDocx(p.story);
  const name = p.story.familyTitle.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80) || 'Family';
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${name}_GetYourHistory_Chronicle.docx"`,
    },
  });
}
