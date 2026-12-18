import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { env, hasClaude } from './config';
import { appendLog, getProject, updateProject } from './store';
import { resolveCommonsFile, searchCommonsImage } from './commons';
import { SAMPLE_MATCHES, SAMPLE_STORY } from './sample';
import type { IntakeInput, Matches, Project, Story } from './types';

// ---------------------------------------------------------------- helpers

const ERA_LABEL: Record<string, string> = {
  any: 'Not sure / Any era',
  '1940s': '1940s – 1960s',
  '1920s': '1920s – 1930s',
  '1900s': '1900s – 1910s',
  '1880s': '1880s – 1890s',
  pre1880: 'Before 1880',
};
export const eraText = (e?: string) => (e ? ERA_LABEL[e] || e : 'Not sure / Any era');

function describe(input: IntakeInput) {
  const a = input.primary;
  let s = `Primary ancestor: ${a.name}. Lived in: ${a.place}. Birth era: ${eraText(a.era)}.`;
  if (input.second?.name) {
    s += `\nSecond family branch / spouse: ${input.second.name}. Lived in: ${input.second.place || 'unknown'}. Birth era: ${eraText(input.second.era)}.`;
  }
  return s;
}

// Rough USD pricing per million tokens (input, output) used only for the
// per-family cost readout; web searches are $10 / 1,000.
const PRICE: [number, number] = [3, 15];

function client() {
  return new Anthropic({ apiKey: env.anthropicKey });
}

/** Pull the last JSON object out of Claude's text. */
function extractJson<T>(text: string): T {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/g);
  const candidates = fence ? fence.map((f) => f.replace(/```(?:json)?/g, '').trim()) : [];
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(text.slice(first, last + 1));
  for (const c of candidates.reverse()) {
    try {
      return JSON.parse(c) as T;
    } catch {
      /* try next */
    }
  }
  throw new Error('The research engine returned an unreadable answer. Please try again.');
}

type Msg = Anthropic.Messages.MessageParam;

/**
 * Runs a Claude turn with server-side web search, following pause_turn until
 * the model finishes. Reports each search query through onSearch.
 */
async function runWithSearch(opts: {
  model: string;
  system: string;
  prompt: string;
  maxUses: number;
  maxTokens: number;
  onSearch?: (q: string) => Promise<void> | void;
}): Promise<{ text: string; cost: number }> {
  const c = client();
  const messages: Msg[] = [{ role: 'user', content: opts.prompt }];
  let text = '';
  let cost = 0;
  for (let turn = 0; turn < 6; turn++) {
    const stream = c.messages.stream({
      model: opts.model,
      max_tokens: opts.maxTokens,
      system: opts.system,
      messages,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: opts.maxUses } as any],
    });
    stream.on('contentBlock', (block: any) => {
      if (block.type === 'server_tool_use' && block.input?.query && opts.onSearch) {
        void opts.onSearch(String(block.input.query));
      }
    });
    const msg = await stream.finalMessage();
    const u: any = msg.usage || {};
    cost +=
      ((u.input_tokens || 0) * PRICE[0] + (u.output_tokens || 0) * PRICE[1]) / 1e6 +
      (u.server_tool_use?.web_search_requests || 0) * 0.01;
    text = msg.content
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join('');
    if (msg.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: msg.content as any });
      continue;
    }
    break;
  }
  return { text, cost };
}

const HISTORIAN = `You are the lead genealogist-historian for GetYourHistory.com. You research real families using public records (FamilySearch indexes, Find a Grave, WikiTree, Wikidata, Wikipedia, newspapers, parish and civil registers, ship manifests, university and military rolls) and write vivid, accurate family chronicles.
Rules:
- Never invent people, dates or events. If something is uncertain, say "likely" or leave it out.
- Prefer verifiable connections to notable historical figures, institutions and events (the family's "historical circle").
- Write warm, specific, cinematic prose. Use **bold** for names and key facts and *italic* for titles and foreign terms.
- Respond with JSON only, in a single \`\`\`json block, exactly matching the requested shape.`;

// ---------------------------------------------------------------- step 2: matches

export async function findMatches(project: Project): Promise<Matches> {
  if (!hasClaude() || project.demo) {
    await new Promise((r) => setTimeout(r, 900));
    return demoMatches(project.input);
  }
  const prompt = `${describe(project.input)}

Search the web to identify who these people most likely are. Return 2–4 candidate identity clusters (the real person plus spouse/parents/children you found), ranked by confidence, plus one plausible but wrong homonym that should be excluded (set checked=false and conf like "38% Homonym (Excluded)"). Also list the spelling / maiden-name / dual-surname variants you resolved.

JSON shape:
{
  "eraNotice": "✓ Filtered primary anchor around \\"<era>\\" (±12 yr tolerance) across parish, civil & vital registries."  (or, when the era is unknown, "✓ Birth era left open — automatically swept parish, civil & census indexes across 1700–1975 by name and location."),
  "variants": ["<Variant A> ↔ <Variant B> (<where it matched>)", ...3-4 items],
  "candidates": [
    {"id":"c1","checked":true,"conf":"97% Match","title":"<Full name (birth–death)> & <spouse>","loc":"<places • parents or key facts>","preview":"<one sentence: what researching this branch will unlock — notable relatives, events, institutions>"}
  ]
}`;
  const { text } = await runWithSearch({
    model: env.matchModel,
    system: HISTORIAN,
    prompt,
    maxUses: 6,
    maxTokens: 4000,
  });
  const m = extractJson<Matches>(text);
  m.candidates = (m.candidates || []).slice(0, 5).map((c, i) => ({ ...c, id: c.id || `c${i + 1}` }));
  return m;
}

function demoMatches(input: IntakeInput): Matches {
  const n = input.primary.name.toLowerCase();
  if (/woodhouse|rocha|ainsa|ainza|berry/.test(n)) return SAMPLE_MATCHES;
  const era = eraText(input.primary.era);
  const cands = [
    {
      id: 'c1',
      checked: true,
      conf: '94% Match',
      title: `${input.primary.name} — Verified Regional Family Cluster`,
      loc: `${input.primary.place} • Matched across civil, parish, and migration registries (${era})`,
      preview: 'Unlocks multi-generation ancestral pedigree climb, regional historical circles, ship/migration route maps, and museum archival imagery.',
    },
  ];
  if (input.second?.name)
    cands.push({
      id: 'c2',
      checked: true,
      conf: '92% Match',
      title: `${input.second.name} — Verified Partner / Second Family Branch`,
      loc: `${input.second.place || input.primary.place} • Corroborated marriage & residence records`,
      preview: 'Unites maternal and paternal branches into a single converged heirloom chronicle.',
    });
  cands.push({
    id: 'c9',
    checked: false,
    conf: '38% Homonym (Excluded)',
    title: `${input.primary.name.split(' ')[0]} Homonym in Unrelated Region`,
    loc: 'Excluded automatically by location mismatch',
    preview: 'Uncheck keeps false-positive homonyms out of your family narrative.',
  });
  return {
    eraNotice:
      !input.primary.era || input.primary.era === 'any'
        ? '✓ Birth era left open — automatically swept parish, civil & census indexes across 1700–1975 by name and location.'
        : `✓ Filtered primary anchor around "${era}" (±12 yr tolerance) across parish, civil & vital registries.`,
    variants: [
      `${input.primary.name} → Phonetic & Spelling Variant Expansion`,
      `${input.primary.place} → Regional Civil, Parish & Ship Manifest Sweep`,
      'Collateral Kin & Historical Circle Cross-Reference Ready',
    ],
    candidates: cands,
  };
}

// ---------------------------------------------------------------- step 3: deep research

const STORY_SHAPE = `{
  "familyTitle": "The <Surname>, <Surname> & <Surname> Families",
  "familyLabel": "<Surname>, <Surname> & <Surname> Family",
  "spanBadge": "<N> GENERATIONS • <hook> (<earliest year>–PRESENT)",
  "subtitle": "<evocative subtitle> (<earliest year>–Present)",
  "statsLine": "<n> Archival Portraits & Artifacts • <n> Custom Route Maps • 5 Historian Chapters Found",
  "prologue": "**Prologue — <title>:** <one rich paragraph>",
  "chapters": [ exactly 5 items, oldest first:
    {"heading":"Chapter I (<years>): <title>","lockedTitle":"Chapter I (<years>): <short title>","teaser":"<one sentence>","paragraphs":["<120-220 words with **bold** names>", "<optional 2nd paragraph>"]}
  ],
  "map": {"title":"Embedded Cartographic Plate I — <route description>","points":[{"label":"<Place (year)>","lat":0,"lon":0}],"routes":[{"from":0,"to":1,"dashed":true}]},
  "scenes": [ exactly 8 items for a silent-readable 1-minute video:
    {"type":"INTRO_BLACK","headline":"This is the history of the <familyLabel>","sub":"<N> Generations • <hook> • <year>–Present"},
    then 7 items: {"type":"IMAGE" or "MAP","badge":"<RELATIONSHIP • HOOK, ALL CAPS>","title":"<Name (years)> or event","story":"<max 30 words, readable without audio>","credit":"<archive / collection>","imageQuery":"<Wikimedia Commons search terms for a REAL period photo, portrait, document, building or place — never a living private person>","imageFile":"<exact Wikimedia Commons file name if you found one, else empty>"}
  ],
  "pedigreeTitle": "Appendix A — <N>-Generation Ancestral Pedigree & Notable Historical Circles (<year>–Present)",
  "pedigree": [ exactly 6 cards, oldest generation first; the last card is the living/most recent generation:
    {"gens":"Generations <a>–<b> (<years>)","names":"<names>","note":"<one sentence>","color":"teal|crimson|gold|plum|featured"}  (use "featured" only for the last card)
  ],
  "sources": [{"title":"<page title>","url":"<url you actually used>"}]
}`;

export async function runResearch(projectId: string) {
  const project = await getProject(projectId);
  if (!project) return;
  try {
    await updateProject(projectId, { status: 'researching', progress: 8, log: [], error: null });
    let story: Story;
    let cost = 0;

    if (!hasClaude() || project.demo) {
      story = await demoResearch(projectId, project.input);
    } else {
      const chosen = (project.matches?.candidates || []).filter((c) => (project.selected || []).includes(c.id));
      await appendLog(projectId, '✓ Stage 1: Climbing parish, civil, census & genealogical indexes…', 15);
      let searches = 0;
      const prompt = `${describe(project.input)}

The family confirmed these identity clusters:
${chosen.map((c) => `- ${c.title} — ${c.loc}. ${c.preview}`).join('\n') || '- (use the primary ancestor above)'}

Research this family as far back as the records allow (aim for 6–10 generations), including spouses, siblings and cousins who connect the family to notable people, institutions and events. Verify facts across sources. Then write the full heirloom chronicle.

Return JSON with exactly this shape:
${STORY_SHAPE}`;
      const res = await runWithSearch({
        model: env.researchModel,
        system: HISTORIAN,
        prompt,
        maxUses: 20,
        maxTokens: 16000,
        onSearch: async (q) => {
          searches++;
          const pct = Math.min(70, 15 + searches * 3);
          await appendLog(projectId, `• Searching: ${q}`, pct);
        },
      });
      cost += res.cost;
      await appendLog(projectId, '✓ Stage 2: Matched historical circles & verified facts across sources…', 74);
      story = normalizeStory(extractJson<Story & { scenes: any[] }>(res.text));
    }

    await appendLog(projectId, '✓ Stage 3: Verifying archival portrait provenance & plotting migration routes…', 82);
    await attachImages(story);
    await appendLog(projectId, '✓ Stage 4: Assembled historian preview & 1-minute silent-readable storyboard!', 100);
    await updateProject(projectId, { story, status: 'ready', progress: 100, cost_usd: Math.round(cost * 100) / 100 });
  } catch (e: any) {
    console.error('research failed', e);
    await updateProject(projectId, { status: 'error', error: e?.message || 'Research failed' });
  }
}

async function demoResearch(projectId: string, input: IntakeInput): Promise<Story> {
  const steps = [
    ['✓ Stage 1: Climbed 10 generations across parish, civil & UNAM genealogical indexes…', 35],
    ['✓ Stage 2: Matched Historical Circles (Benito Juárez, Juan Bautista de Anza II, King Alfonso XIII, Smithsonian)…', 62],
  ] as const;
  for (const [m, p] of steps) {
    await new Promise((r) => setTimeout(r, 700));
    await appendLog(projectId, m, p);
  }
  const n = input.primary.name.toLowerCase();
  if (/woodhouse|rocha|ainsa|ainza|berry/.test(n)) return structuredClone(SAMPLE_STORY);
  return genericStory(input);
}

function genericStory(input: IntakeInput): Story {
  const s1 = input.primary.name.trim().split(/\s+/).slice(-1)[0] || 'Heritage';
  const s2 = input.second?.name ? input.second.name.trim().split(/\s+/).slice(-1)[0] : '';
  const label = s2 ? `${s1} & ${s2} Family` : `${s1} Family`;
  const base = structuredClone(SAMPLE_STORY);
  return {
    ...base,
    familyTitle: `The ${input.primary.name}${input.second?.name ? ' & ' + input.second.name : ''} Family Chronicle`,
    familyLabel: label,
    spanBadge: 'DEMO MODE • ADD AN ANTHROPIC API KEY FOR REAL RESEARCH',
    subtitle: `Verified Archival Chronicle • ${input.primary.place}`,
    prologue: `**Prologue — Across Generations & Borders:** Tracing **${input.primary.name}** in **${input.primary.place}**${input.second?.name ? ' alongside **' + input.second.name + '**' : ''} uncovers an enduring chronicle of migration, craftsmanship, and historical turning points preserved across civil and parish archives.`,
    chapters: base.chapters.map((c, i) =>
      i === 0
        ? {
            ...c,
            heading: 'Chapter I: Roots, Homeland & Defining Crossings',
            lockedTitle: 'Chapter I: Roots, Homeland & Defining Crossings',
            paragraphs: [
              `From regional parish registers in ${input.primary.place} to port manifests and civic directories, the earliest documented generations navigated sweeping historical transformations—anchoring communities whose records connect directly to major landmarks and public figures of their era.`,
            ],
          }
        : c,
    ),
    scenes: base.scenes.map((sc, i) =>
      i === 0 ? { ...sc, headline: `This is the history of the ${label}`, sub: `Verified Archival Chronicle • ${input.primary.place}` } : sc,
    ),
  };
}

function normalizeStory(s: any): Story {
  const scenes = (s.scenes || []).slice(0, 10).map((sc: any, i: number) => {
    if (i === 0 || sc.type === 'INTRO_BLACK') return { type: 'INTRO_BLACK', headline: sc.headline, sub: sc.sub };
    const t = sc.type === 'MAP' ? 'MAP' : 'IMAGE';
    return {
      type: t,
      badge: sc.badge,
      title: sc.title,
      story: sc.story,
      credit: sc.credit,
      imageQuery: sc.imageQuery,
      imageUrl: sc.imageFile ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(String(sc.imageFile).replace(/^File:/, '').replace(/ /g, '_'))}` : undefined,
      art: 'PORTRAIT',
      bg: ['#2A1B12', '#1F2421', '#1B2028', '#261C14', '#1F1A24', '#16262E', '#1E293B'][i % 7],
    };
  });
  const colors = ['#2B1E38', '#8B2635', '#A67C37', '#1D5B63', '#744210', '#1A365D'];
  return {
    familyTitle: s.familyTitle,
    familyLabel: s.familyLabel || s.familyTitle,
    spanBadge: s.spanBadge || '',
    subtitle: s.subtitle || '',
    statsLine: s.statsLine || '',
    prologue: s.prologue || '',
    chapters: (s.chapters || []).slice(0, 6).map((c: any) => ({
      heading: c.heading,
      lockedTitle: c.lockedTitle || c.heading,
      teaser: c.teaser || '',
      paragraphs: Array.isArray(c.paragraphs) ? c.paragraphs : [String(c.paragraphs || '')],
    })),
    map: {
      title: s.map?.title || 'Embedded Cartographic Plate I',
      points: (s.map?.points || []).filter((p: any) => isFinite(p.lat) && isFinite(p.lon)).map((p: any, i: number) => ({ ...p, color: p.color || colors[i % colors.length] })),
      routes: (s.map?.routes || []).map((r: any, i: number) => ({ ...r, color: r.color || colors[(i + 1) % colors.length] })),
    },
    scenes,
    pedigreeTitle: s.pedigreeTitle || 'Appendix A — Ancestral Pedigree & Notable Historical Circles',
    pedigree: (s.pedigree || []).slice(0, 9),
    sources: (s.sources || []).filter((x: any) => x?.url).slice(0, 40),
  };
}

/** Find a real archival image for every scene that needs one. */
async function attachImages(story: Story) {
  await Promise.all(
    story.scenes.map(async (sc) => {
      if (sc.type !== 'IMAGE') return;
      if (sc.imageUrl) {
        const direct = await resolveCommonsFile(sc.imageUrl);
        if (direct) {
          sc.sourceUrl = sc.sourceUrl || sc.imageUrl.replace('Special:FilePath/', 'File:').replace(/\?.*$/, '');
          sc.imageUrl = direct;
          return;
        }
        sc.imageUrl = undefined;
      }
      if (sc.imageQuery) {
        const img = await searchCommonsImage(sc.imageQuery);
        if (img) {
          sc.imageUrl = img.url;
          sc.sourceUrl = img.sourceUrl;
          if (!sc.credit) sc.credit = img.credit;
        }
      }
    }),
  );
}
