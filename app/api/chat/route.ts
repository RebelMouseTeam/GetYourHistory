import { detectSubject, historianNote, subjectOf } from '@/lib/subject';
import { autoTargets, resolveName } from '@/lib/line';
import { absorbAliases, linkPersonFor } from '@/lib/merge';
import { existingFamilyFor } from '@/lib/families';
import { after as afterResponse, NextResponse } from 'next/server';
import { answer } from '@/lib/historian';
import { linkUnplaced } from '@/lib/linking';
import { storyBasis, writeStory } from '@/lib/storyteller';
import { DIRECT, researchPeople, composeAnswer, composeStories, totalMeta, type ResearchTarget } from '@/lib/research';
import { ArchiveOff, candidateToInput, confirmPerson, getPerson, linkPeople, relativesOf, saveStory, searchArchive, toCandidate, upsertPerson, yearsLabel, type ArchivePerson, type Rel } from '@/lib/archive';
import { parseName, fold, parseYears } from '@/lib/names';
import { verify, type Extraction } from '@/lib/extract';
import { accountByVisitor, needsAccount, needsAccountToStart } from '@/lib/accounts';
import { linkMedia } from '@/lib/files';
import type { Profile } from '@/lib/blocks';
import { bumpVisitor, getConversation, getOrCreateVisitor, listConversations, newConversation, saveConversation, saveConversationKeepingPictures } from '@/lib/store';
import { visitorId } from '@/lib/visitor';
import { env, paymentsLive, hasStripe } from '@/lib/config';
import { MAX_FREE_PICKS, confirmedPeople, familyQuota, samePerson, type AnswerMeta, type ChatMessage, type Person } from '@/lib/types';
import { applyFacts, batchMessage, lastCandidates, parseAnswer, pickMessage, type Candidate, type Facts } from '@/lib/blocks';
import { defaultTier, isTier, searchTierFor, tierList, TIERS, type Tier } from '@/lib/models';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Current counter, past conversations, and (optionally) one conversation. */
export async function GET(req: Request) {
  const vid = await visitorId();
  const v = await getOrCreateVisitor(vid);
  const cid = new URL(req.url).searchParams.get('c');
  const conversation = cid ? await getConversation(cid, vid) : null;
  // Older families: place anyone confirmed without a relationship, using the archive's links.
  if (conversation && (await linkUnplaced(conversation.messages).catch(() => false))) await saveConversation(conversation).catch(() => {});
  return NextResponse.json({
    quota: familyQuota(conversation),
    conversations: await listConversations(vid),
    conversation,
    testBypass: env.allowTestBypass,
    // The model picker is a testing tool: shown only while tester mode is on.
    modelPicker: env.allowTestBypass,
    tiers: tierList(),
    defaultTier: defaultTier(),
    paymentsLive: paymentsLive(),
    ...(await (async () => {
      const a = await accountByVisitor(vid).catch(() => null);
      return { account: a?.email || null, accountName: a?.display_name || null, accountPhoto: a?.photo || null };
    })()),
    needsAccount: await needsAccount(vid).catch(() => false),
  });
}

/**
 * POST one of:
 *  - { message }            typed question. With no family yet, our archive is searched first (free);
 *                           otherwise / with { web: true } the historian searches the web (counts 1 question).
 *  - { pick: n }            confirm match n from the latest list (free)
 *  - { keep: [n], remove }  confirm a reviewed list of relatives (free)
 * Confirmed people are saved to the shared people archive, then researched in parallel.
 * Streams newline-delimited JSON events.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const tier = env.allowTestBypass && isTier(body.tier) ? body.tier : defaultTier();
  const vid = await visitorId();
  // No sign-up to begin: a visitor builds their first family freely. A second family needs a free account.
  if (await needsAccount(vid)) return NextResponse.json({ error: 'account_required' }, { status: 401 });
  const before = await getOrCreateVisitor(vid);
  let conv = body.conversationId ? await getConversation(String(body.conversationId), vid) : null;
  // …unless the question belongs to the family they already started: then it simply continues there.
  if (!conv && (await needsAccountToStart(vid)) && !(await existingFamilyFor(vid, String(body.message || '')).catch(() => null))) return NextResponse.json({ error: 'account_required' }, { status: 401 });

  // ---- uploads: results were read by /api/upload and signed; turn them into cards (free)
  if (Array.isArray(body.uploads) && body.uploads.length) {
    const ups: Extraction[] = [];
    for (const u of body.uploads.slice(0, 20)) if (u?.result && verify(u.result, vid, u.sig)) ups.push(u.result as Extraction);
    if (!ups.length) return NextResponse.json({ error: 'Those uploads expired — please upload them again.' }, { status: 400 });
    if (!conv) conv = newConversation(vid, `Uploaded: ${ups.map((u) => u.file).join(', ')}`);
    const tree = confirmedPeople(conv.messages);
    const msg: ChatMessage = {
      role: 'user',
      content: `📎 Uploaded ${ups.length} file${ups.length === 1 ? '' : 's'}: ${ups.map((u) => `${u.file} (${u.kind})`).join('; ')}`,
      at: new Date().toISOString(),
      uploads: ups.map((u) => ({ id: u.upload_id, name: u.file, kind: u.kind, title: u.title, thumb: u.thumb })),
    };
    const text = composeUploads(ups, tree);
    const meta: AnswerMeta = { tier: 'cheap', model: 'reader', modelName: 'File reader', cost: Math.round(ups.reduce((n, u) => n + (u.cost || 0), 0) * 10000) / 10000, searches: 0, seconds: 0, inputTokens: 0, outputTokens: 0 };
    conv.messages.push(msg, { role: 'assistant', content: text, at: new Date().toISOString(), meta });
    conv.cost_usd = Number(conv.cost_usd || 0) + meta.cost;
    conv.updated_at = new Date().toISOString();
    await saveConversation(conv);
    const enc = new TextEncoder();
    const lines = [{ type: 'start', conversationId: conv.id, quota: familyQuota(conv) }, { type: 'delta', text }, { type: 'done', meta }];
    return new Response(enc.encode(lines.map((l) => JSON.stringify(l)).join('\n') + '\n'), { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  // ---- "Generate the stories": each confirmed person's life story — written ONCE by AI from their
  // saved research, stored on the person, and reused instantly (rewritten only if their research changed).
  if (body.stories && conv) {
    const c = conv;
    const tree = confirmedPeople(c.messages);
    const byName = new Map<string, Profile>();
    for (const m of c.messages)
      if (m.role === 'assistant' && !m.stories)
        for (const pr of parseAnswer(m.content).profiles) {
          const k = pr.name.toLowerCase();
          const old = byName.get(k);
          const have = new Set((old?.stories || []).map((x) => x.title));
          byName.set(k, { ...old, ...pr, summary: pr.summary || old?.summary, media: pr.media?.length ? pr.media : old?.media, sources: [...new Set([...(old?.sources || []), ...(pr.sources || [])])], stories: [...(old?.stories || []), ...pr.stories.filter((x) => !have.has(x.title))] });
        }
    const enc = new TextEncoder();
    let gone = false;
    let work: Promise<void> = Promise.resolve();
    const stream = new ReadableStream({
      cancel() {
        gone = true;
      },
      start(controller) {
        const send = (o: unknown) => {
          if (gone) return;
          try {
            controller.enqueue(enc.encode(JSON.stringify(o) + '\n'));
          } catch {
            gone = true;
          }
        };
        work = (async () => {
          const started = Date.now();
          const userMsg: ChatMessage = { role: 'user', content: '✨ Generate the stories', at: new Date().toISOString() };
          c.messages.push(userMsg);
          await saveConversation(c);
          send({ type: 'start', conversationId: c.id, quota: familyQuota(c) });
          const people = tree.filter((p) => p.pid && !p.pid.startsWith('tmp_'));
          send({ type: 'people', list: people.map((p) => ({ key: p.pid, name: p.name, years: p.years, relation: p.relation, details: p.details })) });
          const written = new Map<string, string>();
          let cost = 0, inTok = 0, outTok = 0, wroteNew = 0;
          let next = 0;
          const worker = async () => {
            while (next < people.length) {
              const p = people[next++];
              const key = p.pid!;
              try {
                const ap = await getPerson(key);
                if (!ap) continue;
                const rels = (await relativesOf(key).catch(() => [])).map((r) => ({ name: r.person.full_name, rel: r.rel, years: yearsLabel(r.person) }));
                const basis = storyBasis(ap, rels);
                if (ap.story_md && ap.story_basis === basis) {
                  written.set(fold(p.name), ap.story_md);
                  send({ type: 'person', key, name: p.name, state: 'done', text: 'Story ready' });
                  continue;
                }
                send({ type: 'person', key, name: p.name, state: 'searching', text: ap.story_md ? 'New relatives found — updating their story…' : 'Writing their life story…' });
                const st = await writeStory(ap, rels, tier);
                if (st.md) {
                  await saveStory(key, st.md, basis);
                  written.set(fold(p.name), st.md);
                  wroteNew++;
                }
                cost += st.cost; inTok += st.inTok; outTok += st.outTok;
                send({ type: 'person', key, name: p.name, state: 'done', text: 'Story written and saved' });
              } catch (e: any) {
                console.error('story failed', p.name, e);
                send({ type: 'person', key, name: p.name, state: 'error', text: 'Couldn’t write this one — showing the research instead' });
              }
            }
          };
          await Promise.all(Array.from({ length: Math.min(4, people.length || 1) }, worker));
          const text = composeStories([...byName.values()], tree, written);
          const t = TIERS[(tier === 'gemini_search' ? 'gemini' : tier) as Tier];
          const meta: AnswerMeta = { tier, model: wroteNew ? t.model : 'archive', modelName: wroteNew ? `${t.name} · ${wroteNew} new ${wroteNew === 1 ? 'story' : 'stories'}` : 'Saved stories', cost: Math.round(cost * 10000) / 10000, searches: 0, seconds: Math.round((Date.now() - started) / 100) / 10, inputTokens: inTok, outputTokens: outTok };
          send({ type: 'delta', text });
          send({ type: 'done', meta });
          c.messages.push({ role: 'assistant', content: text, at: new Date().toISOString(), meta, stories: true });
          c.cost_usd = Number(c.cost_usd || 0) + meta.cost;
          c.updated_at = new Date().toISOString();
          await saveConversation(c);
          if (!gone) {
            gone = true;
            try {
              controller.close();
            } catch {}
          }
        })().catch(async (e) => {
          console.error('stories failed', e);
          send({ type: 'error', text: 'Sorry — the stories didn’t finish. Please try again.' });
          if (c.messages[c.messages.length - 1]?.content === '✨ Generate the stories') c.messages.pop();
          await saveConversation(c).catch(() => {});
          if (!gone) {
            gone = true;
            try {
              controller.close();
            } catch {}
          }
        });
      },
    });
    afterResponse(() => work);
    return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  let message = String(body.message || '').trim().slice(0, 4000);
  const extra: Partial<ChatMessage> = {};
  let confirmList: { n: number; c: Candidate }[] = [];
  let carry: Candidate[] = []; // relatives the visitor left undecided: they stay in the next list
  const isManual = Array.isArray(body.manual) && !!conv;
  const isAgain = !!body.again && !!conv;
  const isConfirm = body.pick != null || Array.isArray(body.keep) || !!body.refs || !!body.retry || isManual || isAgain;
  if (isAgain && conv) {
    // "Search again": a fresh search of people already in the tree (parents first). One search each; up to 8 at once.
    const tree0 = confirmedPeople(conv.messages);
    const asked: any[] = (Array.isArray(body.again) ? body.again : [body.again]).slice(0, 8);
    const room = Math.max(1, familyQuota(conv).remaining);
    const whos = asked
      .map((a) => tree0.find((p) => p.name === String(a?.name || '') && (a?.years == null || (p.years || '') === String(a.years || ''))))
      .filter((p, i, all): p is Person => !!p && all.indexOf(p) === i)
      .slice(0, room);
    if (!whos.length) return NextResponse.json({ error: 'That person isn’t in this tree.' }, { status: 404 });
    confirmList = whos.map((who, i) => ({ n: i + 1, c: { ...(who as Candidate), again: true, side: undefined } as Candidate }));
    // Asked for by name: they are searched from now on.
    const names = new Set(whos.map((w) => w.name));
    for (const m of conv.messages) {
      if (m.batch) m.batch.kept = m.batch.kept.map((p) => (names.has(p.name) && p.side ? { ...p, side: undefined } : p));
      if (m.pick && names.has(m.pick.name) && m.pick.side) m.pick = { ...m.pick, side: undefined };
    }
    const who = whos[0];
    message = whos.length === 1 ? `Search again for ${who.name}${who.years ? ` (${who.years})` : ''}: their parents first, then anyone else new.` : `Search further for ${whos.length} people (${whos.map((w) => w.name).join(', ')}): their parents first, then anyone else new.`;
    extra.batch = { kept: [], removed: [] };
  } else if (isManual && conv) {
    // Relatives the family typed in themselves (parents, grandparents…). Living ones are added to this
    // family only — never researched, never put in the shared archive. Those who have died are searched.
    const tree = confirmedPeople(conv.messages);
    const clean = (v: unknown, n: number) => String(v ?? '').replace(/[<>`]/g, '').trim().slice(0, n);
    const list: Candidate[] = (body.manual as any[])
      .slice(0, 12)
      .map((m) => {
        const name = clean(m?.name, 80);
        const born = clean(m?.born, 4).replace(/\D/g, '');
        const rel = clean(m?.rel, 20).toLowerCase();
        const of = clean(m?.of, 80);
        const living = !!m?.living;
        const place = clean(m?.place, 80);
        const gen = Number.isInteger(m?.generation) ? Math.max(-6, Math.min(3, m.generation)) : undefined;
        return { name, years: born ? (living ? `b. ${born}` : `${born}–`) : undefined, rel: rel || undefined, of: of || undefined, relation: rel && of ? `${rel[0].toUpperCase()}${rel.slice(1)} of ${of}` : undefined, generation: gen, details: place ? `Lived in ${place}` : undefined, living, manual: true, nosearch: !!m?.nosearch || undefined } as Candidate;
      })
      .filter((c) => c.name.length >= 2 && !tree.some((p) => samePerson(p, c)));
    if (!list.length) return NextResponse.json({ error: 'Add at least one name.' }, { status: 400 });
    confirmList = list.map((c, i) => ({ n: i + 1, c }));
    message = batchMessage(list, []);
    extra.batch = { kept: [], removed: [] };
  } else if (isConfirm && body.retry && conv) {
    // "Search again": a confirm round that never got its answer (cut off) is run again.
    const last = conv.messages[conv.messages.length - 1];
    if (!last || last.role !== 'user' || !(last.batch || last.pick)) return NextResponse.json({ error: 'Nothing to search again.' }, { status: 400 });
    const kept: Candidate[] = last.batch ? last.batch.kept : [last.pick!];
    conv.messages.pop();
    // That round was already counted when it started; it's counted again when it re-runs.
    conv.people_searched = Math.max(0, Number(conv.people_searched || 0) - kept.length);
    const tree = confirmedPeople(conv.messages);
    confirmList = kept.map((c, i) => ({ n: i + 1, c: tree.length === 0 && i === 0 ? { ...c, generation: c.generation ?? 0 } : c }));
    message = batchMessage(kept, []);
    extra.batch = { kept: [], removed: last.batch?.removed || [] };
  } else if (isConfirm && body.refs && conv) {
    // Tap-to-confirm from ANY list in this family: refs point at {m: answer index, n: card number}.
    if (conv.messages.filter((m) => m.pick || m.batch).length >= MAX_FREE_PICKS) {
      return NextResponse.json({ error: `This family has reached ${MAX_FREE_PICKS} confirmation rounds — start a new family to keep exploring.` }, { status: 429 });
    }
    const pickRef = (r: any): Candidate | null => {
      const msg = conv!.messages[Number(r?.m)];
      if (!msg || msg.role !== 'assistant') return null;
      const list = parseAnswer(msg.content).candidates || [];
      const c = list[Number(r?.n) - 1] || null;
      // "Yes, but fix a detail": the family's corrections go on their copy; the archive keeps the record's.
      if (c && r?.e && typeof r.e === 'object') {
        const fixed = applyFacts(c, r.e);
        return fixed === c ? c : { ...fixed, _orig: c, ...(r?.side ? { side: true } : {}), ...(r?.hold ? { hold: true } : {}) };
      }
      // "Add, but don't search further": in the tree, no search of their own family.
      // "hold": on the line, added now without a search (none left); they can be searched later.
      return c && (r?.side || r?.hold) ? { ...c, ...(r.side ? { side: true } : {}), ...(r.hold ? { hold: true } : {}) } : c;
    };
    const tree = confirmedPeople(conv.messages);
    const have = new Set(tree.map((p) => `${fold(p.name)}|${parseYears(p.years).birth || ''}`));
    const seen = new Set<string>();
    const take = (arr: unknown) =>
      (Array.isArray(arr) ? arr : [])
        .map(pickRef)
        .filter((c): c is Candidate => !!c)
        .filter((c) => {
          const k = `${fold(c.name)}|${parseYears(c.years).birth || ''}`;
          if (have.has(k) || seen.has(k)) return false;
          seen.add(k);
          return true;
        });
    // Never search past the family's allowance: confirm only as many as there are searches left.
    const left = familyQuota(conv).remaining;
    const allKeep = take(body.refs.keep);
    // People added without a search don't use one, so they are never held back by the allowance.
    const keptC = [...allKeep.filter((c) => !c.side && !c.hold).slice(0, Math.max(0, left)), ...allKeep.filter((c) => c.side || c.hold)];
    const removedC = take(body.refs.remove);
    if (!keptC.length && allKeep.length && !removedC.length) return NextResponse.json({ error: 'people_limit', quota: familyQuota(conv) }, { status: 402 });
    if (!keptC.length && !removedC.length) return NextResponse.json({ error: 'Those people are already decided.' }, { status: 400 });
    confirmList = keptC.map((c, i) => ({ n: i + 1, c: tree.length === 0 && i === 0 ? { ...c, generation: 0 } : c }));
    message = batchMessage(keptC, removedC);
    extra.batch = { kept: [], removed: removedC.map((c) => c.name) };
  } else if (isConfirm) {
    // Confirmations are free only for matches we actually showed in this family's latest answer.
    const list = conv ? lastCandidates(conv.messages) : null;
    if (!conv || !list) return NextResponse.json({ error: 'Those matches are no longer available — please use the latest list.' }, { status: 400 });
    if (conv.messages.filter((m) => m.pick || m.batch).length >= MAX_FREE_PICKS) {
      return NextResponse.json({ error: `This family has reached ${MAX_FREE_PICKS} confirmation rounds — start a new family to keep exploring.` }, { status: 429 });
    }
    const valid = (x: unknown) => Number.isInteger(Number(x)) && Number(x) >= 1 && Number(x) <= list.length;
    if (body.pick != null) {
      if (!valid(body.pick)) return NextResponse.json({ error: 'That match is no longer available — please tap one from the latest list.' }, { status: 400 });
      const n = Number(body.pick);
      const first = confirmedPeople(conv.messages).length === 0;
      confirmList = [{ n, c: { ...list[n - 1], generation: first ? 0 : list[n - 1].generation } }];
      message = pickMessage(n, list[n - 1]);
    } else {
      const keep: number[] = [...new Set<number>((body.keep as unknown[]).filter(valid).map(Number))];
      const removed: number[] = [...new Set<number>((Array.isArray(body.remove) ? (body.remove as unknown[]) : []).filter(valid).map(Number))].filter((n) => !keep.includes(n));
      if (!keep.length && !removed.length) return NextResponse.json({ error: 'Mark relatives ✓ or ✕ before submitting.' }, { status: 400 });
      confirmList = keep.map((n) => ({ n, c: list[n - 1] }));
      message = batchMessage(keep.map((n) => list[n - 1]), removed.map((n) => list[n - 1]));
      extra.batch = { kept: [], removed: removed.map((n) => list[n - 1].name) };
      carry = list.filter((_, i) => !keep.includes(i + 1) && !removed.includes(i + 1));
    }
  }
  if (!message) return NextResponse.json({ error: 'Please type a question.' }, { status: 400 });

  // Free archive search: a typed request before anyone is confirmed, unless they asked for the web.
  const tree0 = conv ? confirmedPeople(conv.messages) : [];
  let archiveHits: Candidate[] = [];
  if (!isConfirm && !body.web && tree0.length === 0) {
    try {
      archiveHits = (await searchArchive(message)).map((h) => toCandidate(h.person));
    } catch (e) {
      if (!(e instanceof ArchiveOff)) console.error('archive search failed', e);
    }
  }
  // One family, one place: a first question about a family they already started continues that family.
  let continued = false;
  if (!conv && !body.conversationId && !isConfirm) {
    conv = await existingFamilyFor(vid, message).catch(() => null);
    continued = !!conv;
  }
  // Paywall: each family searches 20 people free (a typed question counts as one), then packs of 100.
  const free = archiveHits.length > 0 && !isConfirm;
  const fq = familyQuota(conv);
  const searching = isManual ? false : isConfirm ? confirmList.some((x) => !x.c.side && !x.c.hold) : !free;
  if (searching && fq.remaining <= 0) {
    return NextResponse.json({ error: 'people_limit', quota: fq }, { status: 402 });
  }

  if (!conv) conv = newConversation(vid, message);
  const userMsg: ChatMessage = { role: 'user', content: message, at: new Date().toISOString(), ...extra, ...(body.web ? { web: true } : {}) };
  // The first thing a family types decides what kind of tree this is: their own, a famous person's, or fiction.
  if (!conv.messages.length && !userMsg.pick && !userMsg.batch && message && message.length < 600) {
    const subject = await detectSubject(message);
    if (subject.kind !== 'family') userMsg.subject = subject;
  }
  conv.messages.push(userMsg);

  // Typed questions count as one search up front; refunded on failure. Confirm rounds count the
  // people searched once the round knows who they are.
  const cost = !isConfirm && !free ? 1 : 0;
  conv.people_searched = Number(conv.people_searched || 0) + cost;
  await saveConversation(conv);

  const enc = new TextEncoder();
  // The work runs to the end and saves even if the phone drops the connection (app switch, screen
  // lock): sending to a closed stream is ignored, and after() keeps the function alive until done.
  let gone = false;
  let away = !!body.away; // started by the server while the family is away
  let work: Promise<void> = Promise.resolve();
  const stream = new ReadableStream({
    cancel() {
      gone = true;
      away = true;
    },
    start(controller) {
      const send = (o: unknown) => {
        if (gone) return;
        try {
          controller.enqueue(enc.encode(JSON.stringify(o) + '\n'));
        } catch {
          gone = true;
          away = true;
        }
      };
      const close = () => {
        if (gone) return;
        gone = true;
        try {
          controller.close();
        } catch {}
      };
      work = (async () => {
      send({ type: 'start', conversationId: conv!.id, quota: familyQuota(conv), ...(continued ? { continued: true } : {}) });
      const started = Date.now();
      try {
        // ---- archive hits: answer instantly, no AI
        if (archiveHits.length) {
          const text = `I found ${archiveHits.length === 1 ? 'someone' : `${archiveHits.length} people`} in our family archive who could match — no search needed, and it's free. Tap ✓ on everyone you recognize: each one is added to your tree and searched for their own relatives.\n\n\`\`\`candidates\n${JSON.stringify(archiveHits)}\n\`\`\`\n\nTip: not here? Search the historical records instead.`;
          send({ type: 'delta', text });
          const meta = { tier, model: 'archive', modelName: 'Our archive', cost: 0, searches: 0, seconds: Math.round((Date.now() - started) / 100) / 10, inputTokens: 0, outputTokens: 0 };
          send({ type: 'done', meta });
          conv!.messages.push({ role: 'assistant', content: text, at: new Date().toISOString(), meta, archive: true });
          conv!.updated_at = new Date().toISOString();
          await saveConversationKeepingPictures(conv!);
          close();
          return;
        }

        // ---- confirmations: save to the archive, link, research everyone in parallel
        if (isConfirm) {
          const treeBefore = confirmedPeople(conv!.messages.slice(0, -1));
          const pidByName = new Map(treeBefore.filter((p) => p.pid).map((p) => [p.name.toLowerCase(), p.pid!]));
          // "Father of Frank D. Berry" must point at the tree's own "Frank D. Berry, MD": use the tree's spelling.
          const treeNames = treeBefore.map((p) => p.name);
          for (const item of confirmList) {
            const real = resolveName(item.c.of, [...treeNames, ...confirmList.map((x) => x.c.name)]);
            if (real && item.c.of && real !== item.c.of) item.c = { ...item.c, of: real, relation: item.c.relation?.split(item.c.of).join(real) };
          }
          const targets: ResearchTarget[] = [];
          const confirmed: Person[] = [];
          // Closest generations first so "of" links can resolve to people confirmed in this same batch.
          // First people in a new tree: the first one accepted is the starting person; anyone the
          // archive already links to them takes their place (mother, husband…) instead of generation 0.
          if (!treeBefore.length && confirmList.length > 1 && confirmList[0].c.pid) {
            const root = confirmList[0].c;
            root.generation = 0;
            try {
              const linked = new Map((await relativesOf(root.pid!)).map((r) => [r.person.id, r.rel]));
              for (const item of confirmList.slice(1)) {
                const rel = item.c.pid ? linked.get(item.c.pid) : undefined;
                if (rel && !item.c.rel) item.c = { ...item.c, rel, of: root.name, of_pid: root.pid, generation: DIRECT[rel] ?? 0, relation: `${rel[0].toUpperCase()}${rel.slice(1)} of ${root.name}` };
              }
            } catch (e) {
              if (!(e instanceof ArchiveOff)) console.error('archive links failed', e);
            }
          }
          const ordered = [...confirmList].sort((a, b) => Math.abs(a.c.generation ?? 0) - Math.abs(b.c.generation ?? 0));
          for (const { n, c } of ordered) {
            let ap: ArchivePerson;
            // Living relatives typed in by the family stay in this family only: no archive, no search.
            if (c.manual && (c.living || c.nosearch)) {
              ap = memoryPerson(c);
              pidByName.set(c.name.toLowerCase(), ap.id);
              confirmed.push({ n, name: c.name, years: c.years, relation: c.relation, generation: c.generation ?? 0, details: c.details, pid: ap.id, rel: c.rel, of: c.of, ...(c.living ? { living: true } : {}), manual: true });
              continue;
            }
            try {
              const existing = c.pid ? await getPerson(c.pid) : null; // tapped a card from our archive
              ap = existing || (await upsertPerson(candidateToInput(c._orig || c))).person;
              await confirmPerson(ap.id, vid, conv!.id);
              const ofPid = c.of_pid || (c.of ? pidByName.get(c.of.toLowerCase()) : undefined);
              const rel = (c.rel || '') as Rel;
              if (ofPid && rel && !ofPid.startsWith('tmp_')) await linkPeople(ofPid, ap.id, rel, 'ai');
              if (c.upload_id) await linkMedia(ap.id, c.upload_id, vid, 'record');
            } catch (e) {
              if (!(e instanceof ArchiveOff)) console.error('archive save failed', e);
              ap = memoryPerson(c);
            }
            pidByName.set(c.name.toLowerCase(), ap.id);
            const p: Person = { n, name: c.name, years: c.years, relation: c.relation, generation: c.generation ?? 0, details: c.details, source: c.source, pid: ap.id, rel: c.rel, of: c.of, of_pid: c.of_pid, interest: c.interest, ...(c.manual ? { manual: true, living: false } : {}), ...(c.corrected ? { corrected: c.corrected, birth_place: c.birth_place } : {}), ...((c as Person).aka ? { aka: (c as Person).aka } : {}), ...((c as any).again ? { again: true } : {}) , ...(c.side ? { side: true } : {}) };
            confirmed.push(p);
            // Never search the same archive person twice in one round.
            // Searches are limited to what the family has left (typed-in relatives beyond that are still added).
            if (!c.side && !c.hold && !targets.some((t) => t.key === ap.id) && (!isManual || targets.length < familyQuota(conv).remaining)) targets.push({ key: ap.id, person: p, archive: ap });
          }
          // Someone confirmed as related to a person who wasn't in the tree yet: that person goes in beside them.
          for (const r of (body.refs?.keep || []) as { e?: Facts }[]) {
            const lp = r?.e ? linkPersonFor({ ...conv!, messages: [...conv!.messages.filter((x) => x !== userMsg), { ...userMsg, batch: { kept: confirmed, removed: [] } }] } as typeof conv & {}, r.e) : null;
            if (lp && !confirmed.some((p) => p.name === lp.name)) confirmed.push(lp);
          }
          if (userMsg.batch) userMsg.batch.kept = confirmed;
          else userMsg.pick = confirmed[0];
          // Someone confirmed with "also known as" names: fold any tree entry under those names into them.
          absorbAliases(conv!);
          await linkUnplaced(conv!.messages).catch(() => false);
          conv!.people_searched = Number(conv!.people_searched || 0) + targets.length;
          send({ type: 'quota', quota: familyQuota(conv) });
          await saveConversationKeepingPictures(conv!);

          // Declined everyone: nothing to research.
          if (!targets.length) {
            const left = carry.length;
            const sideOnly = !isManual && confirmed.length > 0;
            let text = sideOnly
              ? `Added ${confirmed.map((p) => p.name).join(', ')} to your tree without searching further.`
              : isManual
              ? `Added ${confirmed.length} ${confirmed.length === 1 ? 'person' : 'people'} to your tree. Living relatives stay private to your family. Add a relative who has passed away and we'll search the records for them.`
              : `Got it — I've marked ${userMsg.batch?.removed.length || 0} ${userMsg.batch?.removed.length === 1 ? 'person' : 'people'} as not your family.`;
            if (isManual) carry = [];
            if (!isManual && !sideOnly) text += left ? ` ${left} still undecided:\n\n\`\`\`candidates\n${JSON.stringify(carry.map((c) => ({ ...c, earlier: true })))}\n\`\`\`` : ' Ask about someone else, or add a detail — a town, a maiden name, a year — and I\'ll search again.';
            const meta = { tier, model: 'none', modelName: 'No search needed', cost: 0, searches: 0, seconds: 0, inputTokens: 0, outputTokens: 0 };
            send({ type: 'delta', text });
            send({ type: 'done', meta });
            conv!.messages.push({ role: 'assistant', content: text, at: new Date().toISOString(), meta });
            conv!.updated_at = new Date().toISOString();
            await saveConversationKeepingPictures(conv!);
            close();
            return;
          }

          const tree = confirmedPeople(conv!.messages);
          const rejected = conv!.messages.flatMap((m) => m.batch?.removed || []);
          send({ type: 'people', list: targets.map((t) => ({ key: t.key, name: t.archive.full_name, years: t.person.years, relation: t.person.relation, image: ((t.archive.media || []).find((m) => m.kind === 'portrait'))?.url, details: t.person.details || t.archive.stories?.[0]?.title })) });
          const results = await researchPeople(targets, { tree, rejected, tier: searchTierFor(tier), subject: subjectOf(conv!.messages) }, (e) => send(e));
          const text = composeAnswer(results, tree, rejected, carry);
          const meta = totalMeta(results, searchTierFor(tier), started);
          // A search that failed outright isn't counted.
          const failed = results.filter((r) => r.error && !r.relatives.length).length;
          if (failed) {
            conv!.people_searched = Math.max(0, Number(conv!.people_searched || 0) - failed);
            send({ type: 'quota', quota: familyQuota(conv) });
          }
          conv!.cost_usd = Number(conv!.cost_usd || 0) + meta.cost;
          send({ type: 'delta', text });
          send({ type: 'done', meta });
          conv!.messages.push({ role: 'assistant', content: text, at: new Date().toISOString(), meta });
          conv!.updated_at = new Date().toISOString();
          await saveConversationKeepingPictures(conv!);
          const left = away; // the family has left the page: nobody there to start the next search
          close();
          // ---- after the answer, still in the background ----
          // 1) Write each researched person's life story now, so the family's history opens at once later.
          const fresh = results.filter((r) => !r.error && !r.key.startsWith('tmp_') && (r.stories?.length || r.summary));
          let k = 0;
          const writer = async () => {
            while (k < fresh.length) {
              const r = fresh[k++];
              try {
                const ap = await getPerson(r.key);
                if (!ap) continue;
                const rels = (await relativesOf(r.key).catch(() => [])).map((x) => ({ name: x.person.full_name, rel: x.rel, years: yearsLabel(x.person) }));
                const basis = storyBasis(ap, rels);
                if (ap.story_md && ap.story_basis === basis) continue;
                const st = await writeStory(ap, rels, tier);
                if (st.md) await saveStory(r.key, st.md, basis);
              } catch (e) {
                console.error('background story failed', r.name, e);
              }
            }
          };
          await Promise.all(Array.from({ length: Math.min(3, fresh.length) }, writer)).catch(() => {});
          // 2) Nobody new to confirm and the family isn't here: look at the next person on the direct line by ourselves,
          //    so there are people waiting when they come back. Each step uses one of the family's searches.
          const depth = Number(body.autoDepth || 0);
          const foundNew = (parseAnswer(text).candidates || []).length > 0;
          if (left && !foundNew && depth < 6 && familyQuota(conv).remaining > 0) {
            const now = confirmedPeople(conv!.messages);
            const tried = (q: Person) => conv!.messages.some((m) => m.batch?.kept?.some((x) => (x as Person).again && x.name === q.name));
            const next = autoTargets(now, tried)[0];
            if (next) {
              try {
                const r = await fetch(new URL('/api/chat', req.url), {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', cookie: req.headers.get('cookie') || '' },
                  body: JSON.stringify({ conversationId: conv!.id, tier, again: { name: next.name, years: next.years }, autoDepth: depth + 1, away: true }),
                });
                // The next round runs on its own from here; we only needed it to start.
                await r.body?.cancel().catch(() => {});
              } catch (e) {
                console.error('could not continue in the background', e);
              }
            }
          }
          return;
        }

        // ---- typed question: the historian searches the web
        const tree = confirmedPeople(conv!.messages);
        const rejected = conv!.messages.flatMap((m) => m.batch?.removed || []);
        const note = [
          tree.length ? `Confirmed family so far (generation relative to the root):\n${tree.map((p) => `- ${p.name}${p.years ? ` (${p.years})` : ''}${p.relation ? ` — ${p.relation}` : ''} [generation ${p.generation ?? '?'}]`).join('\n')}` : '',
          rejected.length ? `Marked "Not our family" by the visitor: ${rejected.join('; ')}` : '',
          historianNote(subjectOf(conv!.messages)),
        ].filter(Boolean).join('\n\n');
        let text = '';
        let meta: AnswerMeta | undefined;
        for await (const ev of answer(conv!.messages, searchTierFor(tier), note)) {
          if (ev.type === 'delta') text += ev.text;
          if (ev.type === 'done') {
            meta = ev.meta;
            conv!.cost_usd = Number(conv!.cost_usd || 0) + ev.meta.cost;
          }
          send(ev);
        }
        if (!text.trim()) throw new Error('The historian returned an empty answer.');
        // A first search that found no one to confirm isn't counted.
        if (cost && tree.length === 0 && !(parseAnswer(text).candidates || []).length) {
          conv!.people_searched = Math.max(0, Number(conv!.people_searched || 0) - cost);
          send({ type: 'quota', quota: familyQuota(conv) });
        }
        conv!.messages.push({ role: 'assistant', content: text, at: new Date().toISOString(), meta });
        conv!.updated_at = new Date().toISOString();
        await saveConversationKeepingPictures(conv!);
      } catch (e: any) {
        console.error('chat failed', e);
        conv!.people_searched = Math.max(0, Number(conv!.people_searched || 0) - cost);
        conv!.messages.pop();
        await saveConversationKeepingPictures(conv!).catch(() => {});
        send({ type: 'error', text: 'Sorry — the archives didn’t answer that time. Nothing was counted. Please try again.', quota: familyQuota(conv) });
      }
      close();
      })();
    },
  });
  afterResponse(() => work);
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
}

/** Stand-in archive record when the archive tables aren't installed yet. */
function memoryPerson(c: Candidate): ArchivePerson {
  const n = parseName(c.name);
  const now = new Date().toISOString();
  const input = candidateToInput(c);
  return {
    id: `tmp_${Buffer.from(c.name + (c.years || '')).toString('base64url').slice(0, 24)}`,
    full_name: n.full, given_names: n.given, surname: n.surname, maiden_name: n.maiden ?? null,
    given_key: n.givenKey, surname_key: n.surnameKey, maiden_key: n.maidenKey ?? null,
    sex: (input.sex as 'M' | 'F' | 'U') || 'U', birth_date: null, birth_year: input.birth_year ?? null, birth_place: c.birth_place ?? null,
    death_date: null, death_year: input.death_year ?? null, death_place: null, burial_place: null, occupation: null, summary: null,
    facts: [], stories: [], story_count: 0, media: [], relatives_found: [], interest: null, sources: c.source ? [c.source] : [], ext_ids: {}, origin: 'ai',
    confirmations: 1, researched_at: null, created_at: now, updated_at: now,
  };
}

const KIND_ICON: Record<string, string> = { photo: '📷', 'family tree': '🌳', 'family tree file': '🌳', certificate: '📜', census: '📋', 'ship manifest': '🚢', obituary: '📰', newspaper: '📰', letter: '✉️' };

/** One answer for a batch of uploads: what each file is, the stories, and every person as a card. */
function composeUploads(ups: Extraction[], tree: Person[]): string {
  const inTree = new Set(tree.map((p) => `${fold(p.name)}|${parseYears(p.years).birth || ''}`));
  const seen = new Set<string>();
  const cards: Candidate[] = [];
  // Family-tree files first: their starting people are the best first tap.
  for (const u of [...ups].sort((a, b) => Number(!!b.imported) - Number(!!a.imported))) {
    for (const c of u.people) {
      const key = `${fold(c.name)}|${parseYears(c.years).birth || ''}`;
      if (inTree.has(key) || seen.has(key)) continue;
      seen.add(key);
      cards.push(c);
    }
  }
  const people = cards.length;
  const parts = [`## I read ${ups.length === 1 ? 'your file' : `all ${ups.length} files`} · ${people} ${people === 1 ? 'person' : 'people'} found`];
  for (const u of ups) {
    parts.push(`### ${KIND_ICON[u.kind] || '📄'} ${u.title}`);
    if (u.summary) parts.push(u.summary);
    for (const s of u.stories.slice(0, 4)) parts.push(`- **${s.title}** — ${s.text}`);
  }
  if (cards.length) parts.push('```candidates\n' + JSON.stringify(cards.slice(0, 25)) + '\n```');
  else parts.push('I couldn’t find names in these files. Photos with names written on the back, certificates and family trees work best — or type what you know below.');
  const byPerson = new Map<string, Profile>();
  for (const u of ups)
    for (const s of u.stories) {
      const who = s.person || u.people[0]?.name;
      if (!who) continue;
      const c = u.people.find((p) => fold(p.name) === fold(who));
      const p = byPerson.get(fold(who)) || { name: who, years: c?.years, relation: c?.relation, generation: c?.generation, stories: [] };
      p.stories.push({ title: s.title, text: s.text });
      byPerson.set(fold(who), p);
    }
  if (byPerson.size) parts.push('```profiles\n' + JSON.stringify([...byPerson.values()]) + '\n```');
  return parts.join('\n\n');
}
