import { getEntitlements, getProject } from '@/lib/store';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const p = await getProject(id);
  if (!p?.story) return new Response('Not found', { status: 404 });
  const ent = await getEntitlements(id);
  if (!ent.video) return new Response('Purchase the video to download its storyboard.', { status: 402 });
  const payload = {
    generator: 'GetYourHistory.com Storyboard v1',
    family: p.story.familyTitle,
    aspect_ratios: ['16:9', '9:16'],
    silent_readable: true,
    scenes: p.story.scenes,
  };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="GetYourHistory_Storyboard.json"',
    },
  });
}
