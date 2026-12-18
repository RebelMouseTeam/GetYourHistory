import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { promises as fs } from 'fs';
import path from 'path';
import { env, hasSupabase } from './config';
import { BUCKET } from './files';
import { resetLocalArchiveCache } from './archive';

// Beta tools: let testers wipe their own data (or, with the admin code, the whole beta)
// and start over as a brand-new visitor. Only available while tester mode is on
// (ALLOW_TEST_BYPASS is not "false"). Turn it off at launch.

let sb: SupabaseClient | null = null;
const supa = () => (sb ||= createClient(env.supabaseUrl, env.supabaseKey, { auth: { persistSession: false } }));
const DATA_DIR = process.env.VERCEL ? '/tmp/gyh-data' : path.join(process.cwd(), '.data');

export const betaOn = () => env.allowTestBypass;
/** Wiping everyone's data needs BETA_ADMIN_CODE set in the environment and typed in the panel. */
export const wipeAllOn = () => betaOn() && env.betaAdminCode.length >= 6;

const ignorable = (m?: string) => !!m && /does not exist|schema cache/i.test(m);
async function run(label: string, p: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await p;
  if (error && !ignorable(error.message)) throw new Error(`${label}: ${error.message}`);
}

async function removeStorage(paths: (string | null | undefined)[]) {
  const list = [...new Set(paths.filter((p): p is string => !!p))];
  for (let i = 0; i < list.length; i += 100) {
    const { error } = await supa().storage.from(BUCKET).remove(list.slice(i, i + 100));
    if (error) console.error('beta storage remove', error.message);
  }
}

export interface MyData {
  families: number;
  uploads: number;
  questionsUsed: number;
  account: string | null;
}

/** What this visitor has stored (shown in the panel before deleting). */
export async function myData(vid: string): Promise<MyData> {
  if (hasSupabase()) {
    const count = async (t: string) => (await supa().from(t).select('*', { count: 'exact', head: true }).eq('visitor_id', vid)).count || 0;
    const [families, uploads, v, a] = await Promise.all([
      count('conversations'),
      count('uploads'),
      supa().from('visitors').select('questions_used').eq('id', vid).maybeSingle(),
      supa().from('accounts').select('email').eq('visitor_id', vid).maybeSingle(),
    ]);
    return { families, uploads, questionsUsed: (v.data as any)?.questions_used || 0, account: (a.data as any)?.email || null };
  }
  const files = await fs.readdir(DATA_DIR).catch(() => [] as string[]);
  let families = 0;
  for (const f of files.filter((f) => f.startsWith('conv-'))) {
    const c = JSON.parse(await fs.readFile(path.join(DATA_DIR, f), 'utf8').catch(() => '{}'));
    if (c.visitor_id === vid) families++;
  }
  const json = async (n: string) => JSON.parse(await fs.readFile(path.join(DATA_DIR, n), 'utf8').catch(() => 'null'));
  const ups = (await json('uploads.json')) || {};
  const vis = (await json('visitors.json')) || {};
  const accts: any[] = (await json('accounts.json')) || [];
  return {
    families,
    uploads: Object.values(ups).filter((u: any) => u.visitor_id === vid).length,
    questionsUsed: vis[vid]?.questions_used || 0,
    account: accts.find((a) => a.visitor_id === vid)?.email || null,
  };
}

/**
 * Deletes everything that belongs to one visitor: families, uploaded files, question
 * counters and packs, confirmations, GEDCOM import records and the account (email +
 * password). People they added to the shared archive stay, like they would for real users.
 */
export async function deleteVisitor(vid: string) {
  if (hasSupabase()) {
    const { data: ups, error } = await supa().from('uploads').select('id,path_original,path_web,path_thumb').eq('visitor_id', vid);
    if (error && !ignorable(error.message)) throw new Error(error.message);
    await removeStorage((ups || []).flatMap((u: any) => [u.path_original, u.path_web, u.path_thumb]));
    const { data: confs } = await supa().from('person_confirmations').select('person_id').eq('visitor_id', vid);
    await run('person_media', supa().from('person_media').delete().eq('visitor_id', vid));
    await run('uploads', supa().from('uploads').delete().eq('visitor_id', vid));
    await run('confirmations', supa().from('person_confirmations').delete().eq('visitor_id', vid));
    await run('gedcom_imports', supa().from('gedcom_imports').delete().eq('visitor_id', vid));
    await run('accounts', supa().from('accounts').delete().eq('visitor_id', vid));
    // conversations and question_orders cascade from visitors
    await run('visitors', supa().from('visitors').delete().eq('id', vid));
    // Keep each archive person's confirmation count true.
    for (const pid of new Set((confs || []).map((c: any) => c.person_id as string))) {
      const { count } = await supa().from('person_confirmations').select('*', { count: 'exact', head: true }).eq('person_id', pid);
      await supa().from('people').update({ confirmations: count || 0 }).eq('id', pid);
    }
    return;
  }
  // Local JSON backend
  const files = await fs.readdir(DATA_DIR).catch(() => [] as string[]);
  for (const f of files.filter((f) => f.startsWith('conv-'))) {
    const p = path.join(DATA_DIR, f);
    const c = JSON.parse(await fs.readFile(p, 'utf8').catch(() => '{}'));
    if (c.visitor_id === vid) await fs.rm(p, { force: true });
  }
  const edit = async (name: string, fn: (d: any) => any) => {
    const p = path.join(DATA_DIR, name);
    const d = JSON.parse(await fs.readFile(p, 'utf8').catch(() => 'null'));
    if (d) await fs.writeFile(p, JSON.stringify(fn(d)));
  };
  await edit('visitors.json', (d) => (delete d[vid], d));
  await edit('accounts.json', (d: any[]) => d.filter((a) => a.visitor_id !== vid));
  await edit('uploads.json', (d) => Object.fromEntries(Object.entries(d).filter(([, u]: any) => u.visitor_id !== vid)));
  await fs.rm(path.join(DATA_DIR, 'files', vid), { recursive: true, force: true });
  await edit('archive.json', (d) => ({ ...d, confs: (d.confs || []).filter((c: any) => c.visitor_id !== vid) }));
  resetLocalArchiveCache();
}

/** Deletes ALL beta data: every visitor, account, family, upload and the shared people archive. */
export async function wipeEverything() {
  if (hasSupabase()) {
    // Stored files: walk {visitor}/{upload}/file in the bucket.
    const { data: tops } = await supa().storage.from(BUCKET).list('', { limit: 1000 });
    for (const top of tops || []) {
      const { data: subs } = await supa().storage.from(BUCKET).list(top.name, { limit: 1000 });
      for (const sub of subs || []) {
        if (sub.id) {
          await removeStorage([`${top.name}/${sub.name}`]);
          continue;
        }
        const { data: leaf } = await supa().storage.from(BUCKET).list(`${top.name}/${sub.name}`, { limit: 100 });
        await removeStorage((leaf || []).map((f) => `${top.name}/${sub.name}/${f.name}`));
      }
    }
    await run('person_media', supa().from('person_media').delete().neq('upload_id', ''));
    await run('relationships', supa().from('relationships').delete().gte('id', 0));
    await run('person_confirmations', supa().from('person_confirmations').delete().neq('visitor_id', ''));
    await run('people', supa().from('people').delete().neq('id', ''));
    await run('gedcom_imports', supa().from('gedcom_imports').delete().neq('id', ''));
    await run('uploads', supa().from('uploads').delete().neq('id', ''));
    await run('accounts', supa().from('accounts').delete().neq('id', ''));
    await run('question_orders', supa().from('question_orders').delete().neq('ref', ''));
    await run('conversations', supa().from('conversations').delete().neq('id', ''));
    await run('visitors', supa().from('visitors').delete().neq('id', ''));
    return;
  }
  await fs.rm(DATA_DIR, { recursive: true, force: true });
  resetLocalArchiveCache();
}
