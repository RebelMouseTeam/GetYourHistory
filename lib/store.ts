import { PRODUCTS, purchaseKey, type ProductId } from './products';
import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env, hasSupabase } from './config';
import type { ChatMessage, Conversation, Visitor } from './types';

// Storage: Supabase Postgres in production; JSON files for local development.

let sb: SupabaseClient | null = null;
function supa() {
  if (!sb) sb = createClient(env.supabaseUrl, env.supabaseKey, { auth: { persistSession: false } });
  return sb;
}

const DATA_DIR = process.env.VERCEL ? '/tmp/gyh-data' : path.join(process.cwd(), '.data');
async function readJson<T>(name: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(path.join(DATA_DIR, name), 'utf8')) as T;
  } catch {
    return fallback;
  }
}
async function writeJson(name: string, data: unknown) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const p = path.join(DATA_DIR, name);
  await fs.writeFile(p + '.tmp', JSON.stringify(data));
  await fs.rename(p + '.tmp', p);
}

export const newId = (bytes = 12) => crypto.randomBytes(bytes).toString('base64url');
export const validId = (id: string | undefined | null): id is string => !!id && /^[A-Za-z0-9_-]{8,40}$/.test(id);

// ------------------------------------------------------------------ visitors

export async function getOrCreateVisitor(id: string): Promise<Visitor> {
  if (hasSupabase()) {
    const { data, error } = await supa().from('visitors').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return data as Visitor;
    const v: Visitor = { id, created_at: new Date().toISOString(), questions_used: 0, questions_purchased: 0 };
    const ins = await supa().from('visitors').upsert(v, { onConflict: 'id', ignoreDuplicates: true });
    if (ins.error) throw new Error(ins.error.message);
    return v;
  }
  const all = await readJson<Record<string, Visitor>>('visitors.json', {});
  if (!all[id]) {
    all[id] = { id, created_at: new Date().toISOString(), questions_used: 0, questions_purchased: 0 };
    await writeJson('visitors.json', all);
  }
  return all[id];
}

/** Atomically adds to a visitor's counters and returns the new row. */
export async function bumpVisitor(id: string, used: number, purchased: number): Promise<Visitor> {
  if (hasSupabase()) {
    const { data, error } = await supa().rpc('bump_visitor', { p_id: id, p_used: used, p_purchased: purchased });
    if (error) throw new Error(error.message);
    return (Array.isArray(data) ? data[0] : data) as Visitor;
  }
  const all = await readJson<Record<string, Visitor>>('visitors.json', {});
  const v = all[id] || { id, created_at: new Date().toISOString(), questions_used: 0, questions_purchased: 0 };
  v.questions_used = Math.max(0, v.questions_used + used);
  v.questions_purchased = Math.max(0, v.questions_purchased + purchased);
  all[id] = v;
  await writeJson('visitors.json', all);
  return v;
}

// ------------------------------------------------------------------ conversations

export async function getConversation(id: string, visitorId: string): Promise<Conversation | null> {
  if (!validId(id)) return null;
  if (hasSupabase()) {
    const { data, error } = await supa().from('conversations').select('*').eq('id', id).eq('visitor_id', visitorId).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Conversation) || null;
  }
  const c = await readJson<Conversation | null>(`conv-${id}.json`, null);
  return c && c.visitor_id === visitorId ? c : null;
}

export async function listConversations(visitorId: string): Promise<Pick<Conversation, 'id' | 'title' | 'updated_at'>[]> {
  if (hasSupabase()) {
    const { data, error } = await supa()
      .from('conversations')
      .select('id,title,updated_at')
      .eq('visitor_id', visitorId)
      .order('updated_at', { ascending: false })
      .limit(30);
    if (error) throw new Error(error.message);
    return data || [];
  }
  const files = await fs.readdir(DATA_DIR).catch(() => [] as string[]);
  const out: Pick<Conversation, 'id' | 'title' | 'updated_at'>[] = [];
  for (const f of files.filter((f) => f.startsWith('conv-'))) {
    const c = await readJson<Conversation | null>(f, null);
    if (c?.visitor_id === visitorId) out.push({ id: c.id, title: c.title, updated_at: c.updated_at });
  }
  return out.sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 30);
}

export async function saveConversation(c: Conversation): Promise<void> {
  if (hasSupabase()) {
    const { error } = await supa().from('conversations').upsert(c, { onConflict: 'id' });
    if (error) throw new Error(error.message);
    return;
  }
  await writeJson(`conv-${c.id}.json`, c);
}

export function newConversation(visitorId: string, firstQuestion: string): Conversation {
  const now = new Date().toISOString();
  return {
    id: newId(9),
    visitor_id: visitorId,
    created_at: now,
    updated_at: now,
    title: firstQuestion.replace(/\s+/g, ' ').trim().slice(0, 80),
    messages: [] as ChatMessage[],
    cost_usd: 0,
  };
}

// ------------------------------------------------------------------ question-pack orders

/** Records a paid pack once (idempotent on the Stripe session id). Returns true if newly credited. */
export async function recordPackOrder(ref: string, visitorId: string, questions: number, email?: string | null): Promise<boolean> {
  const row = { ref, visitor_id: visitorId, questions, email: email || null, created_at: new Date().toISOString() };
  if (hasSupabase()) {
    const { data, error } = await supa().from('question_orders').upsert(row, { onConflict: 'ref', ignoreDuplicates: true }).select('ref');
    if (error) throw new Error(error.message);
    if (!data?.length) return false;
  } else {
    const all = await readJson<(typeof row)[]>('question_orders.json', []);
    if (all.find((o) => o.ref === ref)) return false;
    all.push(row);
    await writeJson('question_orders.json', all);
  }
  await bumpVisitor(visitorId, 0, questions);
  return true;
}

/**
 * Credits a family purchase once (the Stripe return page and the webhook both call this; the
 * order ref makes it idempotent). Returns the updated conversation, or null if already credited.
 */
export async function grantFamily(ref: string, convId: string, visitorId: string, product: ProductId, item: string | undefined, email?: string | null): Promise<Conversation | null> {
  const row = { ref, conversation_id: convId, visitor_id: visitorId, product, item: item || null, amount_cents: PRODUCTS[product].cents, email: email || null, created_at: new Date().toISOString() };
  if (hasSupabase()) {
    const { data, error } = await supa().from('family_orders').upsert(row, { onConflict: 'ref', ignoreDuplicates: true }).select('ref');
    if (error) throw new Error(error.message);
    if (!data?.length) return null;
  } else {
    const all = await readJson<(typeof row)[]>('family_orders.json', []);
    if (all.find((o) => o.ref === ref)) return null;
    all.push(row);
    await writeJson('family_orders.json', all);
  }
  const c = await getConversation(convId, visitorId);
  if (!c) return null;
  if (PRODUCTS[product].people) c.people_purchased = Number(c.people_purchased || 0) + (PRODUCTS[product].people || 0);
  else c.purchases = [...new Set([...(c.purchases || []), purchaseKey(product, item)])];
  await saveConversation(c);
  return c;
}

// ------------------------------------------------------------------ shares (a family's private link)

export interface Share {
  id: string;
  conversation_id: string;
  visitor_id: string;
  title?: string | null;
  cover?: string | null;
  views: number;
  created_at: string;
  include_living?: boolean; // show living relatives on the shared page (off unless the family turns it on)
}

/** A family by id, whoever owns it (only for share pages: the share id is the key). */
export async function getConversationById(id: string): Promise<Conversation | null> {
  if (!validId(id)) return null;
  if (hasSupabase()) {
    const { data, error } = await supa().from('conversations').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as Conversation) || null;
  }
  return readJson<Conversation | null>(`conv-${id}.json`, null);
}

/** One share link per family; created the first time it's asked for. */
export async function getOrCreateShare(conv: Conversation, title: string, cover?: string): Promise<Share> {
  if (hasSupabase()) {
    const { data } = await supa().from('shares').select('*').eq('conversation_id', conv.id).maybeSingle();
    if (data) {
      if (data.title !== title || (cover && data.cover !== cover)) await supa().from('shares').update({ title, cover: cover || data.cover }).eq('id', data.id);
      return { ...(data as Share), title, cover: cover || data.cover };
    }
    const s: Share = { id: newId(9), conversation_id: conv.id, visitor_id: conv.visitor_id, title, cover: cover || null, views: 0, created_at: new Date().toISOString() };
    const { error } = await supa().from('shares').insert(s);
    if (error) {
      const again = await supa().from('shares').select('*').eq('conversation_id', conv.id).maybeSingle();
      if (again.data) return again.data as Share;
      throw new Error(error.message);
    }
    return s;
  }
  const all = await readJson<Record<string, Share>>('shares.json', {});
  const found = Object.values(all).find((x) => x.conversation_id === conv.id);
  if (found) return found;
  const s: Share = { id: newId(9), conversation_id: conv.id, visitor_id: conv.visitor_id, title, cover: cover || null, views: 0, created_at: new Date().toISOString() };
  all[s.id] = s;
  await writeJson('shares.json', all);
  return s;
}

export async function setShareLiving(id: string, on: boolean) {
  if (hasSupabase()) {
    await supa().from('shares').update({ include_living: on }).eq('id', id);
    return;
  }
  const all = await readJson<Record<string, Share>>('shares.json', {});
  if (all[id]) {
    all[id].include_living = on;
    await writeJson('shares.json', all);
  }
}

export async function getShare(id: string): Promise<Share | null> {
  if (!validId(id)) return null;
  if (hasSupabase()) {
    const { data } = await supa().from('shares').select('*').eq('id', id).maybeSingle();
    return (data as Share) || null;
  }
  return (await readJson<Record<string, Share>>('shares.json', {}))[id] || null;
}

export async function countShareView(id: string) {
  if (hasSupabase()) await supa().rpc('bump_share_views', { p_id: id });
}

/** Records invites; returns the emails not invited before. */
export async function addInvites(shareId: string, emails: string[], fromName: string): Promise<string[]> {
  if (!hasSupabase()) return emails;
  const { data } = await supa().from('share_invites').select('email').eq('share_id', shareId).in('email', emails);
  const had = new Set((data || []).map((r: { email: string }) => r.email));
  const fresh = emails.filter((e) => !had.has(e));
  if (fresh.length) await supa().from('share_invites').insert(fresh.map((email) => ({ share_id: shareId, email, from_name: fromName })));
  return fresh;
}

export async function markInvites(shareId: string, emails: string[], status: 'sent' | 'failed' | 'link') {
  if (!hasSupabase() || !emails.length) return;
  await supa().from('share_invites').update({ status, sent_at: status === 'sent' ? new Date().toISOString() : null }).eq('share_id', shareId).in('email', emails);
}
