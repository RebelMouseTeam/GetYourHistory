import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env, hasSupabase } from './config';
import type { Entitlements, IntakeInput, Project, Sku } from './types';

// Storage: Supabase Postgres in production; a JSON file store for local dev.
// (On Vercel the file store is per-instance and temporary — set Supabase env vars.)

let sb: SupabaseClient | null = null;
function supa() {
  if (!sb) sb = createClient(env.supabaseUrl, env.supabaseKey, { auth: { persistSession: false } });
  return sb;
}

const DATA_DIR = process.env.VERCEL ? '/tmp/gyh-data' : path.join(process.cwd(), '.data');
async function fileRead<T>(name: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(path.join(DATA_DIR, name), 'utf8')) as T;
  } catch {
    return fallback;
  }
}
async function fileWrite(name: string, data: unknown) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const p = path.join(DATA_DIR, name);
  await fs.writeFile(p + '.tmp', JSON.stringify(data));
  await fs.rename(p + '.tmp', p);
}

export function newId() {
  return crypto.randomBytes(9).toString('base64url');
}

export async function createProject(input: IntakeInput, demo: boolean): Promise<Project> {
  const p: Project = {
    id: newId(),
    created_at: new Date().toISOString(),
    input,
    status: 'created',
    progress: 0,
    log: [],
    matches: null,
    selected: null,
    story: null,
    error: null,
    cost_usd: 0,
    demo,
  };
  if (hasSupabase()) {
    const { error } = await supa().from('projects').insert(p);
    if (error) throw new Error(error.message);
  } else {
    await fileWrite(`project-${p.id}.json`, p);
  }
  return p;
}

export async function getProject(id: string): Promise<Project | null> {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return null;
  if (hasSupabase()) {
    const { data, error } = await supa().from('projects').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Project) || null;
  }
  return fileRead<Project | null>(`project-${id}.json`, null);
}

export async function updateProject(id: string, patch: Partial<Project>): Promise<void> {
  if (hasSupabase()) {
    const { error } = await supa().from('projects').update(patch).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const cur = await getProject(id);
  if (!cur) return;
  await fileWrite(`project-${id}.json`, { ...cur, ...patch });
}

export async function appendLog(id: string, msg: string, progress?: number) {
  const cur = await getProject(id);
  if (!cur) return;
  const log = [...(cur.log || []), { t: Date.now(), msg }].slice(-40);
  await updateProject(id, { log, ...(progress !== undefined ? { progress } : {}) });
}

// ---------------------------------------------------------------- orders

export async function grantEntitlement(projectId: string, sku: Sku, ref: string, email?: string | null) {
  const row = { project_id: projectId, sku, ref, email: email || null, created_at: new Date().toISOString() };
  if (hasSupabase()) {
    const { error } = await supa().from('orders').upsert(row, { onConflict: 'ref' });
    if (error) throw new Error(error.message);
    return;
  }
  const all = await fileRead<typeof row[]>('orders.json', []);
  if (!all.find((o) => o.ref === ref)) all.push(row);
  await fileWrite('orders.json', all);
}

export async function getEntitlements(projectId: string): Promise<Entitlements> {
  let skus: string[] = [];
  if (hasSupabase()) {
    const { data, error } = await supa().from('orders').select('sku').eq('project_id', projectId);
    if (error) throw new Error(error.message);
    skus = (data || []).map((r: { sku: string }) => r.sku);
  } else {
    const all = await fileRead<{ project_id: string; sku: string }[]>('orders.json', []);
    skus = all.filter((o) => o.project_id === projectId).map((o) => o.sku);
  }
  return {
    doc: skus.includes('DOC') || skus.includes('BUNDLE'),
    video: skus.includes('VIDEO') || skus.includes('BUNDLE'),
  };
}
