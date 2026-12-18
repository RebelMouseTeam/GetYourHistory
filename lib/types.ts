// Shared data contract between the research engine, the database and every screen.

export type EraId = 'any' | '1940s' | '1920s' | '1900s' | '1880s' | 'pre1880';

export interface Branch {
  name: string;
  place: string;
  era?: string; // era id, decade ("1920s") or "b. ~1929"
}

export interface IntakeInput {
  primary: Branch;
  second?: Branch | null;
}

export interface Candidate {
  id: string;
  title: string;
  loc: string;
  preview: string;
  conf: string; // "98% Match" | "41% Homonym (Excluded)"
  checked: boolean;
}

export interface Matches {
  eraNotice: string;
  variants: string[];
  candidates: Candidate[];
}

export interface Chapter {
  /** e.g. "Chapter II (1853–1902): The Senator's Bride ..." */
  heading: string;
  /** Short teaser shown on the locked card */
  lockedTitle: string;
  teaser: string;
  /** Paragraphs. Inline **bold** and *italic* markup is supported. */
  paragraphs: string[];
}

export interface MapPoint {
  label: string;
  lat: number;
  lon: number;
  color?: string;
}

export interface MapPlate {
  title: string;
  points: MapPoint[];
  /** index pairs into points */
  routes: { from: number; to: number; color?: string; dashed?: boolean }[];
}

export type SceneType = 'INTRO_BLACK' | 'IMAGE' | 'MAP' | 'ART';

export interface Scene {
  type: SceneType;
  headline?: string; // INTRO_BLACK
  sub?: string; // INTRO_BLACK
  badge?: string;
  title?: string;
  story?: string;
  credit?: string;
  imageQuery?: string;
  imageUrl?: string;
  sourceUrl?: string;
  art?: 'MAP' | 'METEORITE' | 'PORTRAIT';
  bg?: string;
}

export interface PedigreeCard {
  gens: string; // "Generations 8–10 (1693–1788)"
  names: string;
  note: string;
  color: 'teal' | 'crimson' | 'gold' | 'plum' | 'featured';
}

export interface Story {
  familyTitle: string; // "The Rocha, Woodhouse ... Families"
  familyLabel: string; // "Rocha, Woodhouse ... Family" (video intro)
  spanBadge: string; // "10 GENERATIONS • 3 OCEANS (1693–PRESENT)"
  subtitle: string; // "Across Oceans & Borders: ..."
  statsLine: string; // "14 Archival Portraits & Artifacts • ..."
  prologue: string; // paragraph with markup
  chapters: Chapter[]; // chapter[0] is free in preview
  map: MapPlate;
  scenes: Scene[];
  pedigree: PedigreeCard[];
  pedigreeTitle: string;
  sources: { title: string; url: string }[];
}

export type ProjectStatus =
  | 'created'
  | 'matching'
  | 'matched'
  | 'researching'
  | 'ready'
  | 'error';

export interface LogLine {
  t: number;
  msg: string;
}

export interface Project {
  id: string;
  created_at: string;
  input: IntakeInput;
  status: ProjectStatus;
  progress: number;
  log: LogLine[];
  matches: Matches | null;
  selected: string[] | null;
  story: Story | null;
  error: string | null;
  cost_usd: number;
  demo: boolean;
}

export type Sku = 'DOC' | 'BUNDLE' | 'VIDEO';

export interface Entitlements {
  doc: boolean;
  video: boolean;
}
