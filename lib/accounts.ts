import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env, hasSupabase } from './config';
import { bumpVisitor, getOrCreateVisitor, listConversations } from './store';

// Email + password accounts. An account owns one visitor id; signing in on a new device
// moves that device's anonymous families, uploads and question packs into the account.

export interface Account {
  id: string;
  email: string;
  password_hash: string;
  visitor_id: string;
  created_at: string;
  last_login_at: string | null;
  age_confirmed_at?: string | null; // ticked "18+, or a parent's OK" at sign-up
  display_name?: string | null;
  bio?: string | null;
  photo?: string | null; // small JPEG data URL
}

let sb: SupabaseClient | null = null;
const supa = () => (sb ||= createClient(env.supabaseUrl, env.supabaseKey, { auth: { persistSession: false } }));
const DATA_DIR = process.env.VERCEL ? '/tmp/gyh-data' : path.join(process.cwd(), '.data');
const FILE = () => path.join(DATA_DIR, 'accounts.json');
async function localAll(): Promise<Account[]> {
  try {
    return JSON.parse(await fs.readFile(FILE(), 'utf8'));
  } catch {
    return [];
  }
}
async function localSave(a: Account[]) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(FILE(), JSON.stringify(a));
}

export const normEmail = (e: string) => String(e || '').trim().toLowerCase();
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200;

function hash(pw: string) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
function check(pw: string, stored: string) {
  const [, s, k] = stored.split('$');
  if (!s || !k) return false;
  const key = crypto.scryptSync(pw, Buffer.from(s, 'base64'), 64, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(k, 'base64');
  return key.length === want.length && crypto.timingSafeEqual(key, want);
}

export async function accountByEmail(email: string): Promise<Account | null> {
  if (hasSupabase()) {
    const { data, error } = await supa().from('accounts').select('*').eq('email', email).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Account) || null;
  }
  return (await localAll()).find((a) => a.email === email) || null;
}

export async function accountByVisitor(vid: string): Promise<Account | null> {
  if (hasSupabase()) {
    const { data, error } = await supa().from('accounts').select('*').eq('visitor_id', vid).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Account) || null;
  }
  return (await localAll()).find((a) => a.visitor_id === vid) || null;
}

/** Creates an account that owns the current visitor's history. */
export async function signUp(emailRaw: string, password: string, vid: string): Promise<Account> {
  const email = normEmail(emailRaw);
  if (!validEmail(email)) throw new UserError('Please enter a valid email address.');
  if (password.length < 8) throw new UserError('Please choose a password of at least 8 characters.');
  if (await accountByEmail(email)) throw new UserError('That email already has an account — please sign in instead.');
  // A visitor id can only belong to one account; if this browser's id is taken, start a fresh one.
  const owner = (await accountByVisitor(vid)) ? crypto.randomBytes(12).toString('base64url') : vid;
  const acct: Account = { id: crypto.randomBytes(9).toString('base64url'), email, password_hash: hash(password), visitor_id: owner, created_at: new Date().toISOString(), last_login_at: new Date().toISOString(), age_confirmed_at: new Date().toISOString() };
  if (hasSupabase()) {
    const { error } = await supa().from('accounts').insert(acct);
    if (error) throw new Error(/duplicate/i.test(error.message) ? 'That email already has an account — please sign in instead.' : error.message);
  } else {
    const all = await localAll();
    all.push(acct);
    await localSave(all);
  }
  await getOrCreateVisitor(owner);
  return acct;
}

/** Checks the password; moves this device's anonymous history into the account. */
export async function signIn(emailRaw: string, password: string, currentVid: string): Promise<Account> {
  const email = normEmail(emailRaw);
  const acct = await accountByEmail(email);
  if (!acct || !check(password, acct.password_hash)) throw new UserError('That email and password don’t match.');
  if (currentVid && currentVid !== acct.visitor_id && !(await accountByVisitor(currentVid))) await mergeVisitor(currentVid, acct.visitor_id);
  if (hasSupabase()) await supa().from('accounts').update({ last_login_at: new Date().toISOString() }).eq('id', acct.id);
  return acct;
}

/** Moves an anonymous visitor's families, uploads, confirmations and purchased questions to another visitor id. */
async function mergeVisitor(from: string, to: string) {
  const anon = await getOrCreateVisitor(from);
  if (hasSupabase()) {
    for (const t of ['conversations', 'uploads', 'question_orders', 'gedcom_imports', 'person_media', 'family_orders', 'shares']) {
      const { error } = await supa().from(t).update({ visitor_id: to }).eq('visitor_id', from);
      if (error && !/does not exist|schema cache/i.test(error.message)) console.error('merge', t, error.message);
    }
    // Confirmations have a (person, visitor) key: move the ones the account doesn't have yet.
    const { data } = await supa().from('person_confirmations').select('person_id').eq('visitor_id', from);
    for (const r of data || []) {
      await supa().from('person_confirmations').upsert({ person_id: r.person_id, visitor_id: to }, { onConflict: 'person_id,visitor_id', ignoreDuplicates: true });
    }
    await supa().from('person_confirmations').delete().eq('visitor_id', from);
  } else {
    const files = await fs.readdir(DATA_DIR).catch(() => [] as string[]);
    for (const f of files.filter((f) => f.startsWith('conv-'))) {
      const p = path.join(DATA_DIR, f);
      const c = JSON.parse(await fs.readFile(p, 'utf8'));
      if (c.visitor_id === from) {
        c.visitor_id = to;
        await fs.writeFile(p, JSON.stringify(c));
      }
    }
    try {
      const up = path.join(DATA_DIR, 'uploads.json');
      const all = JSON.parse(await fs.readFile(up, 'utf8'));
      for (const u of Object.values(all) as any[]) if (u.visitor_id === from) u.visitor_id = to;
      await fs.writeFile(up, JSON.stringify(all));
    } catch {}
  }
  // Carry over question packs they bought while anonymous (free questions don't stack).
  if (anon.questions_purchased) await bumpVisitor(to, 0, anon.questions_purchased);
  if (anon.questions_purchased) await bumpVisitor(from, 0, -anon.questions_purchased);
}

export class UserError extends Error {}

/** Anonymous visitors get one answer; after that they need a free account to keep going. */
/** Without an account a visitor can build one whole family (all its free searches). An account is
 *  asked for only to start a second family or to buy something. */
export async function needsAccount(vid: string): Promise<boolean> {
  if (await accountByVisitor(vid)) return false;
  return (await listConversations(vid)).length > 1;
}

/** Starting another family needs a (free) account. */
export async function needsAccountToStart(vid: string): Promise<boolean> {
  if (await accountByVisitor(vid)) return false;
  return (await listConversations(vid)).length > 0;
}

/** Optional profile: name, a short bio and a small photo. */
export async function updateProfile(id: string, p: { display_name?: string | null; bio?: string | null; photo?: string | null }) {
  const clean: Record<string, string | null> = {};
  if (p.display_name !== undefined) clean.display_name = p.display_name ? String(p.display_name).trim().slice(0, 80) : null;
  if (p.bio !== undefined) clean.bio = p.bio ? String(p.bio).trim().slice(0, 600) : null;
  if (p.photo !== undefined) {
    if (p.photo && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.photo) || p.photo.length > 300_000)) throw new UserError('That photo is too large — please pick another.');
    clean.photo = p.photo || null;
  }
  if (hasSupabase()) {
    const { error } = await supa().from('accounts').update(clean).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const all = await localAll();
  const a = all.find((x) => x.id === id);
  if (a) Object.assign(a, clean);
  await localSave(all);
}
