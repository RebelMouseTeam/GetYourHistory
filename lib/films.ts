import type { Profile } from './blocks';

// Which films a family's history can carry: the whole family, the people we know most about,
// and the "villains" (the scoundrels, feuds and scandals the records turned up).

export const VILLAINS = 'villains'; // the film kind, also what a request stores in place of a person's name

// Words that mark a story as a villain's: crime, scandal, betrayal. Checked against story titles and text.
const DARK = /\b(murder(?:ed|er|s)?|kill(?:ed|ing)|manslaughter|arrest(?:ed)?|convict(?:ed|ion)?|prison|jail(?:ed)?|penitentiary|indict(?:ed|ment)|on trial|stood trial|sentenced|hanged|executed|outlaw|bandit|pirate|smuggl\w+|bootleg\w+|thie(?:f|ves)|theft|stole|robb(?:ed|ery|er)|burglar\w*|embezzl\w+|fraud\w*|swindl\w+|forg(?:ed|ery)|counterfeit\w*|bigam\w+|desert(?:ed|er|ion)|abandon(?:ed)? (?:his|her) (?:wife|husband|family|children)|scandal\w*|disgrac\w+|notorious|infamous|feud\w*|duel\w*|brawl\w*|assault\w*|shot (?:and|a|his|her|the)|stabb\w+|poison\w+|kidnap\w+|blackmail\w*|brib\w+|corrupt\w*|slave ?(?:owner|holder|trader)|enslaved \w+ people|traitor|treason|mutin\w+|lynch\w+|arson\w*|gambl\w+ (?:away|debts?)|bankrupt\w*|sued|lawsuit|divorc\w+ (?:scandal|on grounds))\b/i;

export interface FilmIdeas {
  family: { people: number; stories: number; pictures: number } | null;
  people: { name: string; years?: string; cover?: string; stories: number; pictures: number; hook?: string }[];
  villains: { names: string[]; stories: { who: string; title: string }[] } | null;
}

const darkStories = (p: Profile) => p.stories.filter((s) => DARK.test(`${s.title} ${s.text}`));
const pics = (p: Profile) => (p.media || []).filter((m) => /^https:\/\//.test(m.url));

/** The profiles a villains film is made from, each cut down to its dark stories. */
export function villainProfiles(profiles: Profile[]): Profile[] {
  return profiles.map((p) => ({ ...p, stories: darkStories(p) })).filter((p) => p.stories.length);
}

export function filmIdeas(profiles: Profile[]): FilmIdeas {
  const told = profiles.filter((p) => p.stories.length);
  const stories = told.reduce((n, p) => n + p.stories.length, 0);
  // Enough for a family film: a handful of stories across at least two people.
  const family = told.length >= 2 && stories >= 3 ? { people: told.length, stories, pictures: told.reduce((n, p) => n + pics(p).length, 0) } : null;
  // Enough for one person's film: three stories, or two and a picture. The richest first.
  const people = told
    .map((p) => ({ p, score: p.stories.length * 2 + Math.min(4, pics(p).length) + (pics(p).some((m) => m.kind === 'portrait') ? 2 : 0) }))
    .filter(({ p }) => p.stories.length >= 3 || (p.stories.length >= 2 && pics(p).length >= 1))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ p }) => ({ name: p.name, years: p.years, cover: (pics(p).find((m) => m.kind === 'portrait') || pics(p)[0])?.url, stories: p.stories.length, pictures: pics(p).length, hook: p.stories[0]?.title }));
  const dark = villainProfiles(profiles);
  const villains = dark.length ? { names: dark.map((p) => p.name), stories: dark.flatMap((p) => p.stories.map((s) => ({ who: p.name, title: s.title }))).slice(0, 6) } : null;
  return { family, people, villains };
}
