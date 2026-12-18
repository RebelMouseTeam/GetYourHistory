import 'server-only';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import type { Story } from './types';

const PLUM = '2B1E38';
const GOLD = 'A67C37';

/** Turn "**bold** and *italic*" markup into styled runs. */
function runs(text: string, size = 24): TextRun[] {
  const out: TextRun[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), size, font: 'Georgia' }));
    const t = m[0];
    if (t.startsWith('**')) out.push(new TextRun({ text: t.slice(2, -2), bold: true, size, font: 'Georgia' }));
    else out.push(new TextRun({ text: t.slice(1, -1), italics: true, size, font: 'Georgia' }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), size, font: 'Georgia' }));
  return out;
}

async function fetchImage(url: string): Promise<{ data: Buffer; type: 'jpg' | 'png' } | null> {
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'GetYourHistory/1.0 (https://getyourhistory.com)' },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null;
    const ct = r.headers.get('content-type') || '';
    if (!/jpe?g|png/.test(ct)) return null;
    return { data: Buffer.from(await r.arrayBuffer()), type: ct.includes('png') ? 'png' : 'jpg' };
  } catch {
    return null;
  }
}

export async function buildChronicleDocx(story: Story): Promise<Buffer> {
  const images = await Promise.all(story.scenes.map((s) => (s.type === 'IMAGE' && s.imageUrl ? fetchImage(s.imageUrl) : null)));
  // Spread portraits through the chapters (scene i+1 roughly maps to chapter i).
  const perChapter: { img: { data: Buffer; type: 'jpg' | 'png' }; caption: string }[][] = story.chapters.map(() => []);
  story.scenes.forEach((s, i) => {
    const img = images[i];
    if (!img) return;
    const ch = Math.min(story.chapters.length - 1, Math.max(0, Math.floor(((i - 1) / Math.max(1, story.scenes.length - 1)) * story.chapters.length)));
    perChapter[ch].push({ img, caption: `${s.title || ''} — ${s.credit || 'Archival image'}` });
  });

  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: 'GET YOUR HISTORY • HEIRLOOM ARCHIVAL EDITION', color: GOLD, bold: true, size: 18, characterSpacing: 60, font: 'Georgia' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.TITLE,
      spacing: { before: 200, after: 120 },
      children: [new TextRun({ text: story.familyTitle, bold: true, size: 48, color: PLUM, font: 'Georgia' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: GOLD, space: 8 } },
      children: [new TextRun({ text: story.subtitle, italics: true, size: 26, color: '5B4758', font: 'Georgia' })],
    }),
    new Paragraph({ spacing: { after: 240, line: 360 }, children: runs(story.prologue) }),
  ];

  story.chapters.forEach((ch, ci) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 360, after: 160 },
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: GOLD, space: 8 } },
        children: [new TextRun({ text: ch.heading, bold: true, size: 30, color: PLUM, font: 'Georgia' })],
      }),
    );
    ch.paragraphs.forEach((p) => children.push(new Paragraph({ spacing: { after: 200, line: 360 }, children: runs(p) })));
    for (const { img, caption } of perChapter[ci]) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 120 },
          children: [new ImageRun({ data: img.data, type: img.type, transformation: { width: 420, height: 300 } })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 240 },
          children: [new TextRun({ text: caption, italics: true, size: 18, color: '7C5821', font: 'Georgia' })],
        }),
      );
    }
  });

  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 480, after: 200 },
      children: [new TextRun({ text: story.pedigreeTitle, bold: true, size: 28, color: PLUM, font: 'Georgia' })],
    }),
  );
  story.pedigree.forEach((g) =>
    children.push(
      new Paragraph({
        spacing: { after: 160 },
        children: [
          new TextRun({ text: g.gens.toUpperCase(), bold: true, size: 18, color: GOLD, font: 'Georgia' }),
          new TextRun({ text: g.names, bold: true, size: 22, break: 1, font: 'Georgia' }),
          new TextRun({ text: g.note, size: 20, break: 1, font: 'Georgia' }),
        ],
      }),
    ),
  );

  if (story.sources.length) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 480, after: 200 },
        children: [new TextRun({ text: 'Appendix B — Sources', bold: true, size: 28, color: PLUM, font: 'Georgia' })],
      }),
    );
    story.sources.forEach((s) =>
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          children: [new ExternalHyperlink({ link: s.url, children: [new TextRun({ text: s.title || s.url, style: 'Hyperlink', size: 20 })] })],
        }),
      ),
    );
  }

  const doc = new Document({
    creator: 'GetYourHistory.com',
    title: story.familyTitle,
    sections: [{ properties: {}, children }],
  });
  return Packer.toBuffer(doc);
}
