import type { Entitlements, Project, Story } from './types';

export const FREE_SCENES = 4; // scenes 1–4 play in the free preview
export const FREE_CHAPTERS = 1; // prologue + chapter I are readable for free

/**
 * Remove paid content before it leaves the server. Locked chapters keep their
 * title and teaser (for the locked cards); locked scenes keep only their title.
 */
export function gateStory(story: Story, ent: Entitlements): Story {
  const s: Story = structuredClone(story);
  if (!ent.doc) {
    s.chapters = s.chapters.map((c, i) => (i < FREE_CHAPTERS ? c : { ...c, paragraphs: [] }));
    s.pedigree = [];
    s.sources = s.sources.slice(0, 3);
  }
  if (!ent.video) {
    s.scenes = s.scenes.map((sc, i) =>
      i < FREE_SCENES ? sc : { type: sc.type, title: sc.title, badge: sc.badge, bg: sc.bg, art: sc.art },
    );
  }
  return s;
}

export function publicProject(p: Project, ent: Entitlements) {
  return {
    id: p.id,
    input: p.input,
    status: p.status,
    progress: p.progress,
    log: p.log,
    matches: p.matches,
    selected: p.selected,
    story: p.story ? gateStory(p.story, ent) : null,
    error: p.error,
    cost_usd: p.cost_usd,
    demo: p.demo,
    entitlements: ent,
  };
}

export type PublicProject = ReturnType<typeof publicProject>;
