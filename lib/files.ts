import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env, hasSupabase } from './config';

// Uploaded files: originals + a web-size copy + a thumbnail in the private "family-files"
// bucket, plus an `uploads` row holding everything the AI read. Browsers upload straight
// to storage with one-time signed URLs (no size limit from our host). Locally, files go
// to .data/files through /api/files/local.

export const BUCKET = 'family-files';
export type Variant = 'original' | 'web' | 'thumb';

export interface UploadRow {
  id: string;
  visitor_id: string;
  conversation_id: string | null;
  filename: string;
  mime: string | null;
  bytes: number | null;
  sha256: string | null;
  path_original: string | null;
  path_web: string | null;
  path_thumb: string | null;
  kind: string | null;
  title: string | null;
  extraction: any;
  status: 'uploading' | 'read' | 'failed';
  created_at: string;
  updated_at: string;
}

let sb: SupabaseClient | null = null;
const supa = () => (sb ||= createClient(env.supabaseUrl, env.supabaseKey, { auth: { persistSession: false } }));
const DATA_DIR = process.env.VERCEL ? '/tmp/gyh-data' : path.join(process.cwd(), '.data');
const LOCAL_FILES = path.join(DATA_DIR, 'files');
const SECRET = () => crypto.createHash('sha256').update(`gyh-files|${env.supabaseKey || env.anthropicKey || 'dev'}`).digest();
export const localToken = (p: string, mode: 'put' | 'get') => crypto.createHmac('sha256', SECRET()).update(`${mode}|${p}`).digest('base64url');

async function localRows(): Promise<Record<string, UploadRow>> {
  try {
    return JSON.parse(await fs.readFile(path.join(DATA_DIR, 'uploads.json'), 'utf8'));
  } catch {
    return {};
  }
}
async function saveLocalRows(r: Record<string, UploadRow>) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(path.join(DATA_DIR, 'uploads.json'), JSON.stringify(r));
}
export const localPath = (p: string) => {
  const full = path.resolve(LOCAL_FILES, p);
  if (!full.startsWith(path.resolve(LOCAL_FILES) + path.sep)) throw new Error('bad path');
  return full;
};

const ext = (name: string, mime: string) => {
  const e = name.toLowerCase().match(/\.([a-z0-9]{2,6})$/)?.[1];
  if (e) return e;
  return mime === 'application/pdf' ? 'pdf' : mime.startsWith('image/') ? mime.split('/')[1] : 'bin';
};

export interface BeginFile {
  name: string;
  type: string;
  size: number;
  sha256?: string;
  hasWeb?: boolean;
}
export interface BeginResult {
  id: string;
  reuse: boolean; // same file already read before: no upload needed
  urls: Partial<Record<Variant, string>>;
}

/** Creates upload rows and one-time upload URLs. Identical files the visitor already uploaded are reused. */
export async function beginUploads(vid: string, conversationId: string | null, files: BeginFile[], origin: string): Promise<BeginResult[]> {
  const out: BeginResult[] = [];
  for (const f of files) {
    const sha = f.sha256 && /^[a-f0-9]{64}$/.test(f.sha256) ? f.sha256 : null;
    if (sha) {
      const prev = await findBySha(vid, sha);
      if (prev && prev.status === 'read') {
        out.push({ id: prev.id, reuse: true, urls: {} });
        continue;
      }
    }
    const id = crypto.randomBytes(9).toString('base64url');
    const mime = String(f.type || 'application/octet-stream').slice(0, 100);
    const isImage = mime.startsWith('image/');
    const base = `${vid}/${id}`;
    const row: UploadRow = {
      id, visitor_id: vid, conversation_id: conversationId, filename: String(f.name || 'upload').slice(0, 200), mime,
      bytes: Number(f.size) || null, sha256: sha,
      path_original: `${base}/original.${ext(f.name, mime)}`,
      path_web: isImage && f.hasWeb ? `${base}/web.jpg` : null,
      path_thumb: isImage && f.hasWeb ? `${base}/thumb.jpg` : null,
      kind: null, title: null, extraction: null, status: 'uploading', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    const urls: Partial<Record<Variant, string>> = {};
    for (const v of ['original', 'web', 'thumb'] as Variant[]) {
      const p = row[`path_${v}` as const];
      if (!p) continue;
      if (hasSupabase()) {
        const { data, error } = await supa().storage.from(BUCKET).createSignedUploadUrl(p);
        if (error) throw new Error(error.message);
        urls[v] = data.signedUrl;
      } else urls[v] = `${origin}/api/files/local?p=${encodeURIComponent(p)}&t=${localToken(p, 'put')}`;
    }
    if (hasSupabase()) {
      const { error } = await supa().from('uploads').insert(row);
      if (error) throw new Error(error.message);
    } else {
      const all = await localRows();
      all[id] = row;
      await saveLocalRows(all);
    }
    out.push({ id, reuse: false, urls });
  }
  return out;
}

async function findBySha(vid: string, sha: string): Promise<UploadRow | null> {
  if (hasSupabase()) {
    const { data } = await supa().from('uploads').select('*').eq('visitor_id', vid).eq('sha256', sha).eq('status', 'read').order('created_at', { ascending: false }).limit(1);
    return (data?.[0] as UploadRow) || null;
  }
  return Object.values(await localRows()).find((u) => u.visitor_id === vid && u.sha256 === sha && u.status === 'read') || null;
}

/** An upload row, only if it belongs to this visitor. */
export async function getUpload(id: string, vid: string): Promise<UploadRow | null> {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) return null;
  if (hasSupabase()) {
    const { data, error } = await supa().from('uploads').select('*').eq('id', id).eq('visitor_id', vid).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as UploadRow) || null;
  }
  const u = (await localRows())[id];
  return u && u.visitor_id === vid ? u : null;
}

export async function updateUpload(id: string, patch: Partial<UploadRow>) {
  patch.updated_at = new Date().toISOString();
  if (hasSupabase()) {
    const { error } = await supa().from('uploads').update(patch).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const all = await localRows();
  if (all[id]) Object.assign(all[id], patch);
  await saveLocalRows(all);
}

/** Reads a stored file (for the AI reader). */
export async function readFile(p: string): Promise<Buffer> {
  if (hasSupabase()) {
    const { data, error } = await supa().storage.from(BUCKET).download(p);
    if (error || !data) throw new Error(error?.message || 'File not found in storage — please upload it again.');
    return Buffer.from(await data.arrayBuffer());
  }
  return fs.readFile(localPath(p));
}

/** A short-lived link to view a stored file. */
export async function viewUrl(p: string, origin: string, seconds = 300): Promise<string> {
  if (hasSupabase()) {
    const { data, error } = await supa().storage.from(BUCKET).createSignedUrl(p, seconds);
    if (error || !data) throw new Error(error?.message || 'not found');
    return data.signedUrl;
  }
  return `${origin}/api/files/local?p=${encodeURIComponent(p)}&t=${localToken(p, 'get')}`;
}

/** Links a confirmed archive person to the upload they were found in. */
export async function linkMedia(personId: string, uploadId: string, vid: string, role: 'portrait' | 'record' | 'mention' = 'mention') {
  if (!hasSupabase()) return;
  const { error } = await supa().from('person_media').upsert({ person_id: personId, upload_id: uploadId, role, visitor_id: vid }, { onConflict: 'person_id,upload_id', ignoreDuplicates: true });
  if (error && !/does not exist|schema cache/i.test(error.message)) console.error('person_media', error.message);
}
