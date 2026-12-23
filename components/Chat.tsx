'use client';
import { BETA_FREE } from '@/lib/free';
import { FeedbackLink } from '@/components/Beta';
import { isSidePerson, normName } from '@/lib/line';
import { RELS } from '@/lib/blocks';

/** When the page takes the saved family, the picture answers given in this visit are applied to it
 *  (one may still be on its way to the server), so an answered picture never comes back. */
function mergePhotoAnswers(said: Map<string, PhotoVerdict>, saved: ChatMessage[]): ChatMessage[] {
  if (!said.size) return saved;
  return saved.map((m) => (m.role === 'assistant' && m.content.includes('"media"') ? { ...m, content: [...said].reduce((c, [u, v]) => markPhoto(c, u, v), m.content) } : m));
}

const sameName = (a?: string, b?: string) => !!a && !!b && (a.toLowerCase() === b.toLowerCase() || normName(a) === normName(b));
import PasswordInput from '@/components/PasswordInput';
import { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { applyFacts, batchMessage, generationLabel, lastCandidates as findCandidates, openListIndex, parseAnswer, pickMessage, type Candidate, type Facts, type Profile } from '@/lib/blocks';
import remarkGfm from 'remark-gfm';
import { Wordmark } from './Brand';
import Landing from './Landing';
import Tree from './Tree';
import { FREE_PEOPLE, owns, PEOPLE_PACK, price, SMALL_PACK, type ProductId } from '@/lib/products';
import BetaPanel from './BetaPanel';
import { featureHtml } from '@/lib/feature';
import { familyProfiles, foldAliases, markPhoto, writtenStories, type PhotoVerdict } from '@/lib/history';
import FamilyTree from './FamilyTree';
import Films, { type FilmIdeas } from './Films';
import type { AnswerMeta, ChatMessage, Conversation, Quota } from '@/lib/types';
import { PACK_PRICE, PACK_SIZE, type Person, READY_GENERATIONS, READY_PEOPLE, confirmedPeople, generationSpan, samePerson } from '@/lib/types';

type Ref = { m: number; n: number; e?: Facts; side?: boolean; hold?: boolean };
type Researching = { key: string; name: string; years?: string; relation?: string; image?: string; details?: string; state: 'queued' | 'archive' | 'searching' | 'done' | 'error'; text?: string; found?: number; stories?: number; interest?: number; log: string[]; people?: Candidate[] };
type UploadItem = { name: string; state: 'reading' | 'done' | 'error'; text?: string };
const UPLOAD_ACCEPT = 'image/*,.pdf,application/pdf,.ged,.gedcom';
type ConvSummary = { id: string; title: string; updated_at: string };
type TierOpt = { tier: string; label: string; name: string; blurb: string };

const EXAMPLES = [
  'Evangelina Woodhouse Ainsa, born 1929 in Mexico City, and her husband Horacio Rocha. Her parents were Harold Woodhouse and María de Jesús Ainsa of Sonora.',
];

export default function Chat() {
  const [quota, setQuota] = useState<Quota | null>(null);
  const [convs, setConvs] = useState<ConvSummary[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const convIdNow = convId;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [streaming, setStreaming] = useState('');
  const [err, setErr] = useState('');
  const [testBypass, setTestBypass] = useState(false);
  const [paymentsLive, setPaymentsLive] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [tiers, setTiers] = useState<TierOpt[]>([]);
  const [tier, setTier] = useState('');
  const [modelPicker, setModelPicker] = useState(false);
  const [searchLog, setSearchLog] = useState<string[]>([]);
  const [researching, setResearching] = useState<Researching[]>([]);
  const [uploading, setUploading] = useState<UploadItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [accountLook, setAccountLook] = useState({ name: '', photo: '' });
  const [needsAccount, setNeedsAccount] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [resend, setResend] = useState<null | { id: string; text: string }>(null);
  const [gateWhy, setGateWhy] = useState<'second' | 'buy' | null>(null); // why the sign-up sheet opened // sign-up sheet shown over the page
  const [authMode, setAuthMode] = useState<null | 'signup' | 'signin'>(null);
  const [betaOpen, setBetaOpen] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  // "Continue your family": messages before this index are the saved family (shown as a summary, not as chat).
  const [homeAt, setHomeAt] = useState(0);
  const [homeStamp, setHomeStamp] = useState(0);
  const [homeKeys, setHomeKeys] = useState<string[]>([]);
  const bottom = useRef<HTMLDivElement>(null);

  /**
   * The connection dropped mid-answer (app switch, screen lock, bad signal). The server keeps
   * going and saves the answer, so check the saved family every few seconds until it's there.
   */
  const recover = useCallback(async (cid: string, expected: number) => {
    setBusy(true);
    setResearching([]);
    setStreaming('');
    setStatus('Still searching. This keeps going even if you leave; the results appear here when they are saved.');
    try {
      for (let i = 0; i < 120; i++) {
        await new Promise((res) => setTimeout(res, 3000));
        const j = await fetch(`/api/chat?c=${encodeURIComponent(cid)}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
        const ms: ChatMessage[] = j?.conversation?.messages || [];
        const last = ms[ms.length - 1];
        if (last?.role === 'assistant') {
          setMessages(ms);
          if (j.quota) setQuota(j.quota);
          if (ms.length < expected) setErr('That search didn\'t finish, so nothing was counted. Please try again.');
          return;
        }
      }
      setErr('This is taking unusually long. Reload the page in a minute to see the answer.');
    } finally {
      setBusy(false);
      setStatus('');
    }
  }, []);

  const load = useCallback(async (cid: string | null) => {
    const r = await fetch(`/api/chat${cid ? `?c=${encodeURIComponent(cid)}` : ''}`, { cache: 'no-store' });
    const j = await r.json();
    setQuota(j.quota);
    setConvs(j.conversations || []);
    setTestBypass(!!j.testBypass);
    setPaymentsLive(!!j.paymentsLive);
    setTiers(j.tiers || []);
    setModelPicker(!!j.modelPicker);
    setAccount(j.account || null);
    setAccountLook({ name: j.accountName || '', photo: j.accountPhoto || '' });
    setNeedsAccount(!!j.needsAccount);
    setTier((cur) => cur || (typeof window !== 'undefined' && localStorage.getItem('gyh_tier')) || j.defaultTier || 'cheap');
    const c: Conversation | null = j.conversation;
    setConvId(c?.id || null);
    // Opening a saved family lands on its "Continue your family" screen, not at the end of an old chat.
    const n = c?.messages?.length || 0;
    if (n) jump.current = 'top';
    setHomeAt(n && c!.messages[n - 1].role === 'user' ? n - 1 : n);
    setHomeStamp((x) => x + 1);
    setMessages(c?.messages || []);
    // Came back to a family whose last answer is still being worked on (page was reloaded).
    const last = c?.messages?.[c.messages.length - 1];
    if (c && last?.role === 'user' && Date.now() - Date.parse(last.at) < 6 * 60_000) void recover(c.id, c.messages.length + 1);
  }, [recover]);

  // Initial load (+ returning from Stripe with ?session_id=)
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const cid = qs.get('c');
    const sid = qs.get('paid');
    if (qs.has('beta')) setBetaOpen(true);
    if (qs.get('from')) setInvited(true);
    (async () => {
      if (sid) {
        await fetch('/api/buy/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: sid }) }).catch(() => null);
        window.history.replaceState(null, '', cid ? `/?c=${cid}` : '/');
      }
      // A relative's "collaborate" link: join that family, then open its tree.
      const join = qs.get('join');
      if (join) {
        const j = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: join }) }).then((r) => r.json()).catch(() => null);
        if (j?.conversationId) {
          window.history.replaceState(null, '', `/?c=${j.conversationId}`);
          await load(j.conversationId);
          setDockNote(`You’ve been invited to help with ${j.title}. You can say Yes or No to people, fix details and add relatives. Changes you make are saved for the whole family.`);
          return;
        }
        window.history.replaceState(null, '', '/');
        setErr(j?.error || 'This invitation link no longer works. Ask your relative for a new one.');
      }
      await load(cid);
      // Links from the account home: open the history, video or share sheet straight away.
      // "Download the full history" from the history page: buy, then back to it.
      const buy = qs.get('buy');
      if (cid && buy === 'doc_full') {
        window.history.replaceState(null, '', `/?c=${cid}`);
        const r = await fetch('/api/buy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: cid, product: 'doc_full' }) });
        const j = await r.json().catch(() => ({}));
        if (j.url) return void (window.location.href = j.url); // real checkout (Stripe)
        if (j.granted) return void (window.location.href = `/f/${cid}`);
      }
      const open = qs.get('open');
      if (cid && open) {
        window.history.replaceState(null, '', `/?c=${cid}`);
        if (open === 'doc' || open === 'video') setWant(open);
        else if (open === 'choose-film' || open === 'choose-docs') setChoose(open === 'choose-film' ? 'film' : 'docs');
        else if (open === 'share') setPendingShare(true);
      }
      if (qs.has('new')) {
        window.history.replaceState(null, '', '/');
        openConversation(null);
      }
      // Taps made before going to checkout come back and are sent now.
      try {
        const saved = cid && sessionStorage.getItem(`gyh_taps_${cid}`);
        if (saved) {
          sessionStorage.removeItem(`gyh_taps_${cid}`);
          setTaps(JSON.parse(saved));
        }
      } catch {}
    })();
  }, [load]);

  // Scrolling, like ChatGPT: when you send something, your message moves to the top of the screen
  // ONCE and the answer grows below it. Nothing scrolls while results stream in. Opening a saved
  // family jumps to its latest answer once.
  const jump = useRef<'turn' | 'bottom' | 'top' | null>(null);
  useEffect(() => {
    const how = jump.current;
    if (!how) return;
    jump.current = null;
    requestAnimationFrame(() => {
      if (how === 'top') return window.scrollTo(0, 0);
      if (how === 'bottom') return bottom.current?.scrollIntoView({ block: 'end' });
      const turns = document.querySelectorAll<HTMLElement>('[data-turn]');
      turns[turns.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [messages.length, uploading.length]);

  // Auto-grow the text area like ChatGPT
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 260) + 'px';
  }, [draft]);

  function openConversation(id: string | null) {
    setSidebar(false);
    setErr('');
    window.history.replaceState(null, '', id ? `/?c=${id}` : '/');
    void load(id);
    // The front page opens at its top; the search box is not focused, because focusing it scrolls the page down to it.
    if (!id) {
      window.scrollTo(0, 0);
      setTimeout(() => window.scrollTo(0, 0), 80);
    }
  }

  // The match list in the latest answer, so typing "1" (or "#1") picks that person.
  const lastCandidates = findCandidates(messages);
  const openList = messages[openListIndex(messages)]; // the answer whose list is waiting for ✓ / ✕
  const empty = messages.length === 0;
  // Latest profile of every researched person (for stories, grades and the history preview).
  const profiles: Profile[] = foldAliases(familyProfiles(messages), confirmedPeople(messages));
  const written = writtenStories(messages);
  for (const p of confirmedPeople(messages)) for (const a of p.aka || []) written.delete(a.toLowerCase().normalize('NFD').replace(/[^a-z]/g, ''));
  const storyTotal = profiles.reduce((n, p) => n + p.stories.length, 0);
  // Stories stay hidden while people are being found; "Generate the stories" reveals them.
  const lastReveal = messages.map((m) => !!m.stories).lastIndexOf(true);
  const revealed = lastReveal >= 0;
  const newSinceReveal = messages.slice(lastReveal + 1).some((m) => m.role === 'assistant' && !m.stories && parseAnswer(m.content).profiles.length > 0);
  const [history, setHistory] = useState<null | { kind: 'doc' | 'video'; person?: string }>(null);
  const family = confirmedPeople(messages);
  const familyTitle = (() => {
    const n = new Map<string, number>();
    for (const p of family) for (const w of p.name.split(/\s+/).slice(1)) if (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+$/.test(w)) n.set(w, (n.get(w) || 0) + 1);
    const top = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    return top ? `The ${top} Family` : 'Your family';
  })();
  const standoutName = [...profiles].sort((a, b) => (b.interest ?? 0) - (a.interest ?? 0) || b.stories.length - a.stories.length)[0]?.name;
  const back = Math.max(0, ...family.map((p) => -(p.generation ?? 0)));
  const gens = generationSpan(family); // oldest → youngest, e.g. great-grandparents → children = 5
  const reviewOpen = !!lastCandidates?.length;
  const ready = family.length >= READY_PEOPLE || (back >= READY_GENERATIONS && family.length >= 6);
  const [preview, setPreview] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const [readyDismissed, setReadyDismissed] = useState(false);

  /** Tapping (or typing the number of) a match confirms it. Free — never counts as a question. */
  function pickMatch(n: number) {
    const c = lastCandidates?.[n - 1];
    if (c) void send(undefined, n, c);
  }

  // ---- Tap to add: ✓ / ✕ on any card. Taps are collected for a moment and sent together; taps made
  // while a search is running wait and go out as soon as it finishes.
  const [taps, setTaps] = useState<Record<string, 'keep' | 'remove'>>({});
  const [inFlight, setInFlight] = useState<Record<string, 'keep' | 'remove'>>({});
  const nameKey = (name: string, years?: string) => `${name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}|${(years || '').match(/\d{4}/)?.[0] || ''}`;
  // Everyone the family has ever said Yes to, exactly as each was confirmed (several entries can be one person),
  // so a Yes is never asked for twice, however the dates or the name were written that time.
  const everKept = messages.flatMap((m) => [...(m.batch?.kept || []), ...(m.pick ? [m.pick] : [])]);
  const inTree = new Set([...family, ...everKept].map((p) => nameKey(p.name, p.years)));
  const treePids = new Set([...family, ...everKept].map((p) => p.pid).filter((x): x is string => !!x && !x.startsWith('tmp_')));
  const inTreeName = new Set(family.map((p) => nameKey(p.name)));
  const declinedNames = new Set(messages.flatMap((m) => m.batch?.removed || []).map((n) => nameKey(n)));
  const tapStateFor = (m: number) => (n: number, c: Candidate): TapState => {
    const k = `${m}:${n}`;
    if (inTree.has(nameKey(c.name, c.years)) || (!!(c as Person).pid && treePids.has((c as Person).pid!)) || (!c.years && inTreeName.has(nameKey(c.name))) || family.some((p) => samePerson(p, c))) return 'added';
    const t = taps[k] || inFlight[k];
    if (t === 'keep') return 'adding';
    if (t === 'remove') return 'declining';
    if (declinedNames.has(nameKey(c.name))) return 'declined';
    return 'open';
  };
  // The same person is never shown twice: a card matching someone shown in an earlier list is hidden.
  const hiddenIn = new Map<number, Set<number>>();
  {
    const shown: Candidate[] = [];
    messages.forEach((m, idx) => {
      if (m.role !== 'assistant') return;
      const cs = parseAnswer(m.content).candidates || [];
      const hide = new Set<number>();
      cs.forEach((c, k) => {
        if (shown.some((x) => samePerson(x, c))) hide.add(k + 1);
        else shown.push(c);
      });
      if (hide.size) hiddenIn.set(idx, hide);
    });
  }
  // Everyone already showing in a list (so live results don't show them twice).
  const listedPeople = messages.flatMap((m) => (m.role === 'assistant' ? parseAnswer(m.content).candidates || [] : []));
  const listedKeys = new Set(messages.flatMap((m) => (m.role === 'assistant' ? parseAnswer(m.content).candidates || [] : []).map((c) => nameKey(c.name, c.years))));
  // How many people across all lists still wait for ✓ / ✕ (0 = we've found everyone we can).
  // Each person counts once, even if they show up in more than one list.
  const openKeys: string[] = [];
  const openWho = new Set<string>();
  const personAt = (k: string) => {
    const [m, n] = k.split(':').map(Number);
    return parseAnswer(messages[m]?.content || '').candidates?.[n - 1];
  };
  messages.forEach((m, idx) => {
    if (m.role !== 'assistant') return;
    const st = tapStateFor(idx);
    (parseAnswer(m.content).candidates || []).forEach((c, k) => {
      const who = nameKey(c.name, c.years);
      if (hiddenIn.get(idx)?.has(k + 1)) return;
      if (st(k + 1, c) === 'open' && !openWho.has(who)) (openWho.add(who), openKeys.push(`${idx}:${k + 1}`));
    });
  });
  const openPeople = openKeys.length;
  // The people waiting when the family was opened: one fixed list, so cards fold away in place.
  useEffect(() => {
    setHomeKeys(openKeys.filter((k) => Number(k.split(':')[0]) < homeAt));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeStamp, messages.length === 0]);
  const homeItems = homeKeys.map((k) => ({ k, c: personAt(k) })).filter((x): x is { k: string; c: Candidate } => !!x.c && Number(x.k.split(':')[0]) < homeAt);
  // Top bar counts move the moment you tap ✓ (taps not yet sent count too).
  const tappedIn = new Set(Object.entries(taps).filter(([, v]) => v === 'keep').map(([k]) => personAt(k)).filter((c): c is Candidate => !!c).map((c) => nameKey(c.name, c.years)).filter((w) => !inTree.has(w)));
  const confirmedCount = family.length + tappedIn.size;
  const foundTotal = new Set([...listedKeys, ...family.map((p) => nameKey(p.name, p.years))]).size;
  // Confirm all, up to the searches left (the rest wait; the milestone card shows at the limit).
  const searchesLeft = quota ? Math.max(0, quota.remaining - tappedIn.size) : openPeople;
  const confirmable = Math.min(openPeople, searchesLeft);
  // ---- People found while a search is still running: shown to confirm the moment each one turns up.
  // Their Yes / No is kept by name and handed to the finished list when the round's answer arrives.
  const [liveTaps, setLiveTaps] = useState<Record<string, 'keep' | 'remove'>>({});
  const liveFound: Candidate[] = [];
  if (busy) {
    const seenLive = new Set<string>();
    for (const r of researching)
      for (const c of r.people || []) {
        const k = nameKey(c.name, c.years);
        if (seenLive.has(k) || listedKeys.has(k) || inTree.has(k) || (!c.years && inTreeName.has(nameKey(c.name))) || declinedNames.has(nameKey(c.name))) continue;
        if (family.some((p) => samePerson(p, c)) || listedPeople.some((x) => samePerson(x, c)) || liveFound.some((x) => samePerson(x, c))) continue;
        seenLive.add(k);
        liveFound.push(c);
      }
  }
  const liveState = (_n: number, c: Candidate): TapState => {
    const t = liveTaps[nameKey(c.name, c.years)];
    return t === 'keep' ? 'adding' : t === 'remove' ? 'declining' : 'open';
  };
  const liveDecide = (ns: number[], action: 'keep' | 'remove') => {
    if (needsAccount && !account) setGateOpen(true);
    setLiveTaps((t) => ({ ...t, ...Object.fromEntries(ns.map((n) => liveFound[n - 1]).filter(Boolean).map((c) => [nameKey(c.name, c.years), action])) }));
  };
  const liveOpen = liveFound.filter((c) => !liveTaps[nameKey(c.name, c.years)]);
  useEffect(() => {
    if (busy || !Object.keys(liveTaps).length) return;
    const idx = messages.length - 1;
    const cs = messages[idx]?.role === 'assistant' ? parseAnswer(messages[idx].content).candidates || [] : [];
    const moved: Record<string, 'keep' | 'remove'> = {};
    cs.forEach((c, k) => {
      const t = liveTaps[nameKey(c.name, c.years)];
      if (t) moved[`${idx}:${k + 1}`] = t;
      if (t === 'keep' && liveSide.current[nameKey(c.name, c.years)]) sideKeys.current[`${idx}:${k + 1}`] = liveSide.current[nameKey(c.name, c.years)];
    });
    setLiveTaps({});
    if (Object.keys(moved).length) setTaps((t) => ({ ...t, ...moved }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, messages.length]);
  const lastAsked = messages[messages.length - 1]?.role === 'user' ? messages[messages.length - 1] : undefined;
  const searchingNames = (lastAsked?.batch?.kept || (lastAsked?.pick ? [lastAsked.pick] : [])).map((p) => p.name);
  const waitingCount = openPeople + liveOpen.length;
  const confirmAll = () => {
    // Main-line people are searched (as many as there are searches left); side people are just added.
    let room = searchesLeft;
    const yes: Record<string, 'keep'> = {};
    const yesLive: Record<string, 'keep'> = {};
    for (const x of waitingAll) {
      const side = sideOf(x.c);
      if (!side && room <= 0) continue;
      if (!side) room--;
      if (x.id.startsWith('live:')) (yesLive[x.id.slice(5)] = 'keep'), side && (liveSide.current[x.id.slice(5)] = 'side');
      else (yes[x.id] = 'keep'), side && (sideKeys.current[x.id] = 'side');
    }
    if (needsAccount && !account) setGateOpen(true);
    setTaps((t) => ({ ...t, ...yes }));
    setLiveTaps((t) => ({ ...t, ...yesLive }));
  };
  // ---- The tree is the main screen: everyone waiting sits in it, and one of them is "in hand" to confirm.
  const waitingRaw: { id: string; c: Candidate }[] = [
    ...openKeys.map((k) => ({ id: k, c: personAt(k) as Candidate })).filter((x) => x.c),
    ...liveOpen.map((c) => ({ id: 'live:' + nameKey(c.name, c.years), c })),
  ];
  // Main line first (ancestors and descendants); people off it (a later wife, a great-uncle) come last
  // and are added without a search unless the family asks for one.
  const sideOf = (c: Candidate) => isSidePerson(c, family, waitingRaw.map((x) => x.c));
  const waitingAll = [...waitingRaw.filter((x) => !sideOf(x.c)), ...waitingRaw.filter((x) => sideOf(x.c))];
  const liveSide = useRef<Record<string, 'side' | 'hold'>>({});
  const confirmableAll = Math.min(waitingRaw.filter((x) => !sideOf(x.c)).length, searchesLeft) + waitingRaw.filter((x) => sideOf(x.c)).length;
  const [focusId, setFocusId] = useState<string | null>(null);
  const [treeSel, setTreeSel] = useState(false); // a confirmed person is open under the tree
  const [dockMore, setDockMore] = useState(false); // the card under the nav is opened up for more detail
  const curIdx = Math.max(0, waitingAll.findIndex((x) => x.id === focusId));
  const cur = waitingAll[curIdx] as { id: string; c: Candidate } | undefined;
  const decideCur = (choice: 'keep' | 'remove' | 'only' | 'hold') => {
    if (!cur) return;
    const action: 'keep' | 'remove' = choice === 'remove' ? 'remove' : 'keep';
    const key = cur.id.startsWith('live:') ? cur.id.slice(5) : cur.id;
    const store = cur.id.startsWith('live:') ? liveSide.current : sideKeys.current;
    if (choice === 'only') store[key] = 'side';
    else if (choice === 'hold') store[key] = 'hold';
    else delete store[key];
    setFocusId(waitingAll[curIdx + 1]?.id || waitingAll[curIdx - 1]?.id || null); // the next person comes up in the same place
    if (cur.id.startsWith('live:')) {
      if (needsAccount && !account) setGateOpen(true);
      setLiveTaps((t) => ({ ...t, [cur.id.slice(5)]: action }));
    } else {
      const [m, n] = cur.id.split(':').map(Number);
      decideFor(m)([n], action);
    }
  };
  // In the tree: everyone waiting, plus those just answered Yes whose search hasn't brought them in yet.
  const treePending: Candidate[] = [
    ...waitingAll.map((x) => x.c),
    ...Object.keys({ ...taps, ...inFlight }).filter((k) => ({ ...inFlight, ...taps })[k] === 'keep').map((k) => personAt(k) as Candidate).filter(Boolean),
    ...liveFound.filter((c) => liveTaps[nameKey(c.name, c.years)] === 'keep'),
  ];
  const ws = family.length > 0 || waitingAll.length > 0;
  
  const decideFor = (m: number) => (ns: number[], action: 'keep' | 'remove') => (needsAccount && !account && setGateOpen(true), setTaps((t) => ({ ...t, ...Object.fromEntries(ns.map((n) => [`${m}:${n}`, action])) })));
  const limitHit = useRef(false);
  const accountHit = useRef(false);
  // Added without a search: 'side' = off the direct line, not to be searched; 'hold' = on the line, search later (no searches left).
  const sideKeys = useRef<Record<string, 'side' | 'hold'>>({});
  const cardEdits = useRef<Record<string, Facts>>({}); // corrections typed on a card, sent with its Yes // the server asked for an account: keep the taps and ask
  useEffect(() => {
    if (busy || !Object.keys(taps).length || (needsAccount && !account)) return;
    // Out of searches: only what needs no search (a No, or an add without searching) can go now.
    const noSearches = !!quota && quota.remaining <= 0;
    const ready = Object.fromEntries(Object.entries(taps).filter(([k, v]) => !noSearches || v === 'remove' || sideKeys.current[k])) as typeof taps;
    if (!Object.keys(ready).length) return;
    const timer = setTimeout(() => {
      const batch = ready;
      setTaps((t) => Object.fromEntries(Object.entries(t).filter(([k]) => !(k in batch))) as typeof t);
      setInFlight((f) => ({ ...f, ...batch }));
      limitHit.current = false;
      accountHit.current = false;
      const refs = { keep: [] as Ref[], remove: [] as Ref[] };
      for (const [k, v] of Object.entries(batch)) {
        const [m, n] = k.split(':').map(Number);
        refs[v].push({ m, n, ...(v === 'keep' && cardEdits.current[k] ? { e: cardEdits.current[k] } : {}), ...(v === 'keep' && sideKeys.current[k] ? { [sideKeys.current[k]]: true } : {}) });
      }
      void send(undefined, undefined, undefined, undefined, false, false, refs).finally(() => {
        setInFlight({});
        // Out of searches: keep the taps waiting; they go out as soon as more searches are unlocked.
        if (limitHit.current || accountHit.current) setTaps((t) => ({ ...batch, ...t }));
      });
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taps, busy, quota?.remaining, needsAccount, account]);

  /** Submit a reviewed list of relatives in one go (free). keep/remove are 1-based card numbers. */
  function submitReview(keep: number[], remove: number[]) {
    if (!lastCandidates || (!keep.length && !remove.length)) return;
    void send(undefined, undefined, undefined, { keep, remove });
  }

  async function send(override?: string, pickN?: number, pickC?: Candidate, review?: { keep: number[]; remove: number[] }, web?: boolean, stories?: boolean, refs?: { keep: Ref[]; remove: Ref[] }, retry?: ChatMessage, manual?: ManualPerson[], againIn?: Person | Person[]) {
    const againList = againIn ? (Array.isArray(againIn) ? againIn : [againIn]).slice(0, 8) : [];
    const again = againList[0];
    let text = stories ? '✨ Generate the stories' : (override ?? draft).trim();
    const num = !pickN && text.match(/^#?\s*(\d{1,2})\.?$/);
    if (num && lastCandidates) {
      const n = Number(num[1]);
      if (n >= 1 && n <= lastCandidates.length) {
        pickN = n;
        pickC = lastCandidates[n - 1];
      }
    }
    if (pickN && pickC) text = pickMessage(pickN, pickC);
    if (review && lastCandidates) text = batchMessage(review.keep.map((n) => lastCandidates[n - 1]), review.remove.map((n) => lastCandidates[n - 1]));
    const refC = (r: Ref) => {
      const c = parseAnswer(messages[r.m]?.content || '').candidates?.[r.n - 1];
      return c && r.e ? applyFacts(c, r.e) : c;
    };
    const keptC = refs ? refs.keep.map((r) => { const c = refC(r); return c && r.side ? { ...c, side: true } : c; }).filter((c): c is Candidate => !!c) : [];
    const removedC = refs ? refs.remove.map(refC).filter((c): c is Candidate => !!c) : [];
    if (refs) text = batchMessage(keptC, removedC);
    if (retry) text = retry.content;
    const manualC: Candidate[] = (manual || []).map((m) => ({ name: m.name, years: m.born ? (m.living ? `b. ${m.born}` : `${m.born}–`) : undefined, rel: m.rel, of: m.of, relation: `${m.rel[0].toUpperCase()}${m.rel.slice(1)} of ${m.of}`, generation: m.generation, living: m.living, manual: true }));
    if (manual) text = batchMessage(manualC, []);
    if (again) text = againList.length > 1 ? `Search further for ${againList.length} people` : `Search again for ${again.name}`;
    const isPick = !!(pickN && pickC) || !!review || !!refs || !!retry || !!manual || !!again;
    if (!text || busy) return;
    if (!isPick && !stories && !(empty && !web) && quota && quota.remaining <= 0) return;
    setSearchLog([]);
    setResearching([]);
    setErr('');
    setBusy(true);
    setStatus('Opening the archives…');
    setStreaming('');
    setDraft('');
    setNudge('');
    // Taps (✓ / ✕) work in the background: keep the page exactly where it is.
    if (!refs) jump.current = 'turn';
    setMessages((m) => [
      ...m,
      {
        role: 'user',
        content: text,
        at: new Date().toISOString(),
        ...(retry
          ? { batch: retry.batch, pick: retry.pick }
          : again
          ? { batch: { kept: againList.map((p, i) => ({ ...p, n: i + 1, again: true }) as Person), removed: [] } }
          : manual
          ? { batch: { kept: manualC.map((c, i) => ({ n: i + 1, ...c })), removed: [] } }
          : refs
          ? { batch: { kept: keptC.map((c, i) => ({ n: i + 1, ...c, ...(family.length === 0 && i === 0 ? { generation: 0 } : {}) })), removed: removedC.map((c) => c.name) } }
          : review && lastCandidates
          ? {
              batch: {
                kept: review.keep.map((n) => ({ n, ...lastCandidates[n - 1] })),
                removed: review.remove.map((n) => lastCandidates[n - 1].name),
              },
            }
          : pickN && pickC
            ? { pick: { n: pickN, name: pickC.name, years: pickC.years, relation: pickC.relation, generation: family.length ? pickC.generation : 0 } }
            : {}),
      },
    ]);
    let answer = '';
    let meta: AnswerMeta | undefined;
    let failed = false;
    let accepted: string | null = null; // conversation id once the server saved the question
    let continued: string | null = null; // the question went into a family they already had
    let dropped: string | null = null;
    const expected = messages.length + 2; // + this question + its answer
    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          stories ? { stories: true, conversationId: convId, tier } : again ? { again: againList.map((p) => ({ name: p.name, years: p.years })), conversationId: convId, tier } : manual ? { manual, conversationId: convId, tier } : retry ? { retry: true, conversationId: convId, tier } : refs ? { refs, conversationId: convId, tier } : review ? { keep: review.keep, remove: review.remove, conversationId: convId, tier } : pickN ? { pick: pickN, conversationId: convId, tier } : { message: text, conversationId: convId, tier, web: !!web },
        ),
      });
      if (!r.ok || !r.body) {
        const j = await r.json().catch(() => ({}));
        if (j.quota) setQuota(j.quota);
        if (j.error === 'account_required') {
          setNeedsAccount(true);
          setGateWhy(!convId ? 'second' : null);
          setGateOpen(true);
          if (refs) {
            // A Yes/No: keep the taps — they go through as soon as the account exists.
            accountHit.current = true;
            setMessages((m) => m.slice(0, -1)); // nothing was saved yet
            return;
          }
          throw new Error(!convId ? 'You already have a family started here. Continue it, or create a free account to start another.' : 'Create your free account to keep going — your family is saved.');
        }
        if (j.error === 'people_limit') {
          limitHit.current = true;
          setMessages((m) => m.slice(0, -1));
          if (!isPick) setDraft(text);
          return;
        }
        throw new Error(j.error || 'Something went wrong.');
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.type === 'quota') {
            setQuota(ev.quota);
            continue;
          }
          if (ev.type === 'start') {
            accepted = ev.conversationId;
            if (ev.continued) continued = ev.conversationId;
            setQuota(ev.quota);
            if (!convId) {
              setConvId(ev.conversationId);
              window.history.replaceState(null, '', `/?c=${ev.conversationId}`);
            }
          } else if (ev.type === 'status') {
            setStatus(ev.text);
            setSearchLog((l) => [...l, ev.text.replace(/^Searching:\s*/, '')].slice(-12));
          } else if (ev.type === 'people') {
            setResearching(ev.list.filter((x: Researching, i: number, all: Researching[]) => all.findIndex((y) => y.key === x.key) === i).map((x: Researching) => ({ ...x, state: 'queued' as const, log: [] })));
            setStatus('');
          } else if (ev.type === 'person') {
            setResearching((list) =>
              list.map((x) =>
                x.key === ev.key
                  ? { ...x, state: ev.state, text: ev.text, people: ev.people ?? x.people, found: ev.found ?? x.found, stories: ev.stories ?? x.stories, interest: ev.interest ?? x.interest, log: ev.state === 'searching' && ev.text ? [...x.log, ev.text].slice(-3) : x.log }
                  : x,
              ),
            );
          } else if (ev.type === 'delta') {
            answer += ev.text;
            setStreaming(answer);
            setStatus('');
          } else if (ev.type === 'done') {
            meta = ev.meta;
          } else if (ev.type === 'error') {
            failed = true;
            if (ev.quota) setQuota(ev.quota);
            setErr(ev.text);
          }
        }
      }
      if (failed) {
        setMessages((m) => m.slice(0, -1));
        if (!isPick) setDraft(text);
      } else if (!meta && accepted) {
        // Stream ended without the answer: the connection dropped. The server is still working.
        dropped = accepted;
      } else {
        setMessages((m) => [...m, { role: 'assistant', content: answer, at: new Date().toISOString(), meta, ...(stories ? { stories: true } : {}) }]);
        void fetch('/api/chat', { cache: 'no-store' }).then((r) => r.json()).then((j) => setConvs(j.conversations || []));
        // Take the family exactly as it was saved (each person tied to their record, names and links settled),
        // so the page's own quick copy never shows someone twice.
        if (accepted && isPick) {
          const cid = accepted;
          void fetch(`/api/chat?c=${cid}`, { cache: 'no-store' })
            .then((r) => r.json())
            .then((j) => {
              const saved = j?.conversation?.messages as ChatMessage[] | undefined;
              if (saved?.length && !busyRef.current) setMessages((m) => (saved.length >= m.length ? mergePhotoAnswers(photoSaid.current, saved) : m));
            })
            .catch(() => {});
        }
      }
    } catch (e: any) {
      if (accepted) dropped = accepted; // lost the connection after the server took the question
      else {
        setMessages((m) => m.slice(0, -1));
        if (!isPick) setDraft(text);
        setErr(e?.message || 'Something went wrong.');
      }
    } finally {
      setBusy(false);
      setStatus('');
      setStreaming('');
      setResearching([]);
      setSearchLog([]);
    }
    if (dropped) await recover(dropped, expected);
    // It was a family they'd already started: show the whole family, not just this question.
    if (continued) {
      await load(continued);
      setErr('');
    }
  }

  // "I've already done my research": a family tree file rebuilds the whole tree at once; photos and documents follow.
  const [imported, setImported] = useState<null | { root: string; people: number; inFile: number; generations: number; withStories: number; cut: number; more: number }>(null);
  const [importing, setImporting] = useState('');
  const [filmsFor, setFilmsFor] = useState<null | { id: string; title: string; films: FilmIdeas; filmsAsked: { what: string; at: string }[] }>(null);
  const [filmsBusy, setFilmsBusy] = useState(false);
  async function chooseFilms(id?: string | null) {
    const c = id || convIdNow;
    if (!c || filmsBusy) return;
    setFilmsBusy(true);
    const j = await fetch(`/api/films?c=${c}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setFilmsBusy(false);
    if (j?.films && (j.films.family || j.films.people.length || j.films.villains)) setFilmsFor(j);
    else void openVideo();
  }
  async function importResearch(list: FileList | File[], root: string) {
    const files = [...list].slice(0, 20);
    if (!files.length || busy || importing) return;
    const isGed = (f: File) => /\.(ged|gedcom)$/i.test(f.name);
    const ged = files.find(isGed);
    const rest = files.filter((f) => f !== ged);
    if (!ged) return void uploadFiles(files);
    setErr('');
    setImporting(`Reading ${ged.name}…`);
    try {
      const prep = await prepareUpload(ged);
      const begin = await fetch('/api/files/begin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: null, files: [{ name: ged.name, type: prep.type, size: prep.original.size, sha256: prep.sha256, hasWeb: false }] }) });
      const bj = await begin.json().catch(() => ({}));
      if (bj.error === 'account_required') {
        setNeedsAccount(true);
        throw new Error('Create your free account to upload your tree.');
      }
      if (!begin.ok) throw new Error(bj.error || 'Couldn’t start the upload.');
      const up = bj.uploads[0];
      if (!up.reuse) {
        const url = up.urls.original as string;
        const put = await fetch(url, { method: 'PUT', body: prep.original, headers: { 'Content-Type': prep.type, 'x-upsert': 'false', ...(url.includes('/storage/v1/') ? { apikey: bj.apikey } : {}) } });
        if (!put.ok) throw new Error('Saving the file failed. Please try again.');
      }
      setImporting('Rebuilding your family tree…');
      const r = await fetch('/api/tree-import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uploadId: up.id, root }) });
      const j = await r.json().catch(() => ({}));
      if (j.error === 'account_required') {
        setNeedsAccount(true);
        throw new Error('Create your free account to upload your tree.');
      }
      if (!r.ok) throw new Error(j.error || 'We couldn’t read that family tree file.');
      window.history.replaceState(null, '', `/?c=${j.conversationId}`);
      await load(j.conversationId);
      setImported({ root: j.root, people: j.people, inFile: j.inFile, generations: j.generations, withStories: j.withStories, cut: j.cut, more: rest.length });
      setImporting('');
      // Photos and documents sent with the tree are read next; the people in them come up to confirm.
      if (rest.length) void uploadFiles(rest, j.conversationId);
    } catch (e: any) {
      setImporting('');
      setErr(e?.message || 'Upload failed.');
    }
  }

  /** Upload anything: each file is read on the server one at a time (3 in parallel), then all results become one answer. */
  async function uploadFiles(list: FileList | File[], into?: string) {
    const convId = into || convIdNow;
    const files = [...list].slice(0, 20);
    if (!files.length || busy) return;
    setErr('');
    setBusy(true);
    jump.current = 'bottom';
    setUploading(files.map((f) => ({ name: f.name, state: 'reading' as const })));
    const results: { result: unknown; sig: string }[] = [];
    let next = 0;
    const mark = (i: number, u: Partial<UploadItem>) => setUploading((l) => l.map((x, k) => (k === i ? { ...x, ...u } : x)));
    await Promise.all(
      Array.from({ length: Math.min(3, files.length) }, async () => {
        while (next < files.length) {
          const i = next++;
          const f = files[i];
          try {
            const prep = await prepareUpload(f);
            const begin = await fetch('/api/files/begin', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ conversationId: convId, files: [{ name: f.name, type: prep.type, size: prep.original.size, sha256: prep.sha256, hasWeb: !!prep.web }] }),
            });
            const bj = await begin.json().catch(() => ({}));
            if (bj.error === 'account_required') {
              setNeedsAccount(true);
              throw new Error('Create your free account to upload more.');
            }
            if (!begin.ok) throw new Error(bj.error || 'Couldn’t start the upload.');
            const up = bj.uploads[0];
            if (!up.reuse) {
              mark(i, { text: 'Saving to your private family archive…' });
              const put = async (url: string, blob: Blob, type: string) => {
                const r = await fetch(url, { method: 'PUT', body: blob, headers: { 'Content-Type': type, 'x-upsert': 'false', ...(url.includes('/storage/v1/') ? { apikey: bj.apikey } : {}) } });
                if (!r.ok) throw new Error('Saving the file failed — please try again.');
              };
              await put(up.urls.original, prep.original, prep.type);
              if (prep.web && up.urls.web) await put(up.urls.web, prep.web, 'image/jpeg');
              if (prep.thumb && up.urls.thumb) await put(up.urls.thumb, prep.thumb, 'image/jpeg');
            }
            mark(i, { text: up.reuse ? 'Already in your archive — reusing what I read' : 'Reading every name, date and place…' });
            const r = await fetch('/api/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uploadId: up.id, conversationId: convId, tier }) });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(j.error === 'account_required' ? 'Create your free account to upload more.' : j.error || 'Couldn’t read this file.');
            results.push({ result: j.result, sig: j.sig });
            mark(i, { state: 'done', text: `${j.result.title} · ${j.result.people.length} ${j.result.people.length === 1 ? 'person' : 'people'}` });
          } catch (e: any) {
            mark(i, { state: 'error', text: e?.message || 'Couldn’t read this file.' });
          }
        }
      }),
    );
    try {
      if (results.length) {
        const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uploads: results, conversationId: convId }) });
        const t = await r.text();
        const start = t.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((e) => e.type === 'start');
        if (!r.ok || !start) throw new Error('We couldn’t add those files — please try again.');
        const id = start.conversationId as string;
        window.history.replaceState(null, '', `/?c=${id}`);
        await load(id);
      } else setErr('None of those files could be read. Photos (JPG/PNG), PDFs and GEDCOM (.ged) files work best.');
    } catch (e: any) {
      setErr(e?.message || 'Upload failed.');
    } finally {
      setBusy(false);
      setTimeout(() => setUploading((l) => l.filter((x) => x.state === 'error')), 400);
    }
  }

  /** Buy for this family: checkout (or granted right away for testers before payments are live). */
  async function buyProduct(product: ProductId, item?: string): Promise<boolean> {
    setErr('');
    if (!convId) return false;
    // Buying needs a (free) account, so purchases are never lost.
    if (!account) {
      setNeedsAccount(true);
      setGateWhy('buy');
      setGateOpen(true);
      return false;
    }
    try {
      if (Object.keys(taps).length) sessionStorage.setItem(`gyh_taps_${convId}`, JSON.stringify(taps));
    } catch {}
    const r = await fetch('/api/buy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, product, item }) });
    const j = await r.json().catch(() => ({}));
    if (j.url) return void (window.location.href = j.url), false;
    if (j.granted) {
      try {
        sessionStorage.removeItem(`gyh_taps_${convId}`);
      } catch {}
      if (j.quota) setQuota(j.quota);
      return true;
    }
    setErr(j.error || 'Checkout is unavailable right now.');
    return false;
  }

  async function bypass() {
    const r = await fetch('/api/questions/bypass', { method: 'POST' });
    if (r.ok) setQuota((await r.json()).quota);
  }

  async function buy() {
    setErr('');
    const r = await fetch('/api/questions/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: convId }),
    });
    const j = await r.json().catch(() => ({}));
    if (j.url) window.location.href = j.url;
    else setErr(j.error || 'Checkout is unavailable right now.');
  }

  // Pair each question with its answer for display
  const pairs: { q: ChatMessage; a?: ChatMessage; n: number; at: number }[] = [];
  let typed = 0;
  messages.forEach((m, at) => {
    if (m.role === 'user') pairs.push({ q: m, n: m.pick || m.batch ? 0 : ++typed, at });
    else if (pairs.length) pairs[pairs.length - 1].a = m;
  });
  const out = quota ? quota.remaining <= 0 : false;
  // At the free limit: a dialog offers the history (ready now) or more people. Shown once per family when the
  // limit is reached, and again whenever ✓ is tapped while out of searches.
  // Read/watch asked for: write the stories first if needed (after any search still running), then open.
  const [want, setWant] = useState<null | 'doc' | 'video'>(null);
  const storiesAsked = useRef(false);
  useEffect(() => {
    if (!want || busy) return;
    const open = () => (setHistory({ kind: want }), setWant(null), setBuilder(null), (storiesAsked.current = false));
    // Stories already written: open at once with what's saved — never research or rewrite on the way.
    if (((revealed || written.size > 0) && !newSinceReveal) || storiesAsked.current) return void open();
    storiesAsked.current = true;
    // Open when the stories are written (or right away if that fails — the history shows what we have).
    void send(undefined, undefined, undefined, undefined, false, true).finally(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, busy, revealed, newSinceReveal]);
  // Sharing: a private link to the family's history (99¢ — a pretend purchase until payments are on).
  const [pendingShare, setPendingShare] = useState(false);
  useEffect(() => {
    if (pendingShare && convId) {
      setPendingShare(false);
      void shareFamily();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingShare, convId]);
  // "None of these": ask for one more name (a parent, sibling or child usually finds the rest).
  // Who to search next to reach 20: the oldest people in the tree whose parents aren't in it yet.
  const searchedNames = new Set(profiles.map((p) => p.name.toLowerCase()));
  // Photos the search found of people in the tree, waiting for "yes, that's them" or "no".
  const [photoGone, setPhotoGone] = useState<Record<string, true>>({}); // links that didn't load
  const photosToCheck = (() => {
    const mine = profiles.filter((pr) => family.some((p) => samePerson(p, pr)));
    const answered = new Set(mine.flatMap((pr) => (pr.media || []).filter((m) => m.confirmed).map((m) => m.url)));
    const seenUrl = new Set<string>();
    return mine
      .flatMap((pr) => (pr.media || []).filter((m) => !m.confirmed && !answered.has(m.url) && !photoGone[m.url] && !seenUrl.has(m.url) && seenUrl.add(m.url)).map((m) => ({ name: family.find((p) => samePerson(p, pr))?.name || pr.name, m })))
      .sort((a, b) => Number(b.m.kind === 'portrait') - Number(a.m.kind === 'portrait'));
  })();
  // Every picture found for people in the tree (for the count in the bar).
  const photoTotal = new Set(profiles.filter((pr) => family.some((p) => samePerson(p, pr))).flatMap((pr) => (pr.media || []).filter((m) => !photoGone[m.url]).map((m) => m.url))).size;
  // People in the tree whose pictures haven't been looked for yet: look now, a few at a time. Uses no searches.
  const busyRef = useRef(false);
  busyRef.current = busy;
  const [photoHunt, setPhotoHunt] = useState<{ left: number; found: number } | null>(null);
  const huntFor = useRef<string | null>(null);
  const [huntTick, setHuntTick] = useState(0); // bumped when the family asks for more pictures
  useEffect(() => {
    // (Runs alongside a search: a search starting or ending no longer stops the picture hunt for good.)
    if (!convId || huntFor.current === convId) return;
    const need = profiles.some((pr) => family.some((p) => samePerson(p, pr)) && (pr.mediaMore || (!pr.mediaTried && !(pr.media || []).length) || (pr.media || []).some((m) => m.kind === 'portrait' && !m.confirmed && !m.seen)));
    if (!need) return;
    huntFor.current = convId;
    const cid = convId;
    let stop = false;
    (async () => {
      let found = 0;
      for (let i = 0; i < 40 && !stop; i++) {
        const r = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: cid }) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
        if (!r || stop) break;
        found += r.found || 0;
        setPhotoHunt({ left: r.left || 0, found });
        if (r.found) {
          const j = await fetch(`/api/chat?c=${cid}`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
          if (!stop && j?.conversation?.messages && !busyRef.current) await photoChain.current.then(() => { if (!stop && !photoPending.current) setMessages((m) => { const saved = j.conversation.messages as ChatMessage[]; return saved.length >= m.length ? mergePhotoAnswers(photoSaid.current, saved) : m; }); });
        }
        if (!r.left || !r.done) break;
      }
      if (!stop) setTimeout(() => setPhotoHunt(null), 5000);
    })();
    return () => {
      stop = true;
      // Stopped part-way (the family changed, or more pictures were asked for): allow it to start again.
      if (huntFor.current === cid) huntFor.current = null;
      setPhotoHunt(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convId, huntTick]);
  // Answers are saved one request at a time (and "keep all" in a single request), so none overwrites another;
  // while any are still being saved, nothing fetched from the server replaces what the family sees.
  const photoChain = useRef<Promise<unknown>>(Promise.resolve());
  const photoPending = useRef(0);
  const photoSaid = useRef(new Map<string, PhotoVerdict>());
  const answerPhotos = (items: { url: string; verdict: PhotoVerdict }[]) => {
    if (!items.length) return;
    for (const it of items) photoSaid.current.set(it.url, it.verdict);
    setMessages((ms) => ms.map((x) => (x.role === 'assistant' ? { ...x, content: items.reduce((c, it) => markPhoto(c, it.url, it.verdict), x.content) } : x)));
    setDockMore(false);
    if (!convId) return;
    const cid = convId;
    photoPending.current++;
    photoChain.current = photoChain.current
      .then(() => fetch('/api/photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: cid, items }) }))
      .catch(() => {})
      .finally(() => void photoPending.current--);
  };
  const answerPhoto = (url: string, verdict: PhotoVerdict) => answerPhotos([{ url, verdict }]);
  // No parent in the tree: nobody is listed as their father or mother, and they aren't listed as someone's son or daughter.
  const noParents = (p: Person) =>
    !family.some((x) => ['father', 'mother', 'parent'].includes((x.rel || '').toLowerCase()) && sameName(x.of, p.name)) &&
    !(['son', 'daughter', 'child'].includes((p.rel || '').toLowerCase()) && family.some((x) => sameName(x.name, p.of)));
  const triedAgain = (p: Person) => messages.some((m) => m.batch?.kept?.some((k) => (k as Person).again && k.name === p.name));
  const searchable = family.filter((p) => !(p.manual && p.living));
  // Direct line, oldest first: people whose parents aren't in the tree and who haven't had a second look.
  const nextAll: Person[] = searchable
    .filter((p) => !p.side && noParents(p) && !triedAgain(p))
    .sort((a, b) => Number(searchedNames.has(a.name.toLowerCase())) - Number(searchedNames.has(b.name.toLowerCase())) || (a.generation ?? 0) - (b.generation ?? 0) || Number(!!a.living) - Number(!!b.living));
  const nextToSearch = nextAll.slice(0, 3);
  // Side branches the family could open next (a wife's or a brother's own family).
  const sideAll: Person[] = searchable.filter((p) => p.side).sort((a, b) => Number(/brother|sister|sibling/i.test(a.rel || '')) - Number(/brother|sister|sibling/i.test(b.rel || '')) || (a.generation ?? 0) - (b.generation ?? 0));
  const sideNext = sideAll.slice(0, 3);
  // Already looked at twice with nothing new: still possible, but last.
  const retryAll: Person[] = searchable.filter((p) => !p.side && noParents(p) && triedAgain(p));
  // The years the family's records cover: earliest year on record to the latest (today, if anyone is living).
  const span = (() => {
    const now = new Date().getFullYear();
    let from = 0, to = 0;
    for (const p of family) {
      const ys = (p.years || '').match(/\b(1[5-9]\d\d|20\d\d)\b/g)?.map(Number).filter((y) => y <= now) || [];
      for (const y of ys) (from = from ? Math.min(from, y) : y), (to = Math.max(to, y));
      if (ys.length && (/living/i.test(p.years || '') || /\d{4}\s*[–-]\s*$/.test(p.years || '') || p.living)) to = now;
    }
    return { from: from || undefined, to: to || undefined };
  })();
  const [notSame, setNotSame] = useState<Record<string, true>>({});
  useEffect(() => {
    try {
      setNotSame(JSON.parse(localStorage.getItem('pw-not-same') || '{}'));
    } catch {}
  }, []);
  const twins = (() => {
    const out: { a: Person; b: Person; key: string }[] = [];
    for (let i = 0; i < family.length; i++)
      for (let j = i + 1; j < family.length; j++) {
        const [a, b] = [family[i], family[j]];
        if (!a.rel || (a.rel || '').toLowerCase() !== (b.rel || '').toLowerCase() || !sameName(a.of, b.of)) continue;
        const [x, y] = [normName(a.name).split(' '), normName(b.name).split(' ')];
        const [s1, l1] = x.length <= y.length ? [x, y] : [y, x];
        if (s1.length < 2 || s1[0] !== l1[0] || !s1.every((w) => l1.includes(w))) continue;
        const ya = (a.years || '').match(/\d{4}/g) || [], yb = (b.years || '').match(/\d{4}/g) || [];
        if (ya[0] && yb[0] && ya[0] !== yb[0] && (a.years || '')[0] !== '–' && (b.years || '')[0] !== '–' && !/^d\./.test(a.years || '') && !/^d\./.test(b.years || '')) continue; // different birth years
        // The same saved person seen twice (one copy is the page's own, not yet matched to the saved one): not a real double.
        if (a.name === b.name && (!a.pid || !b.pid || a.pid === b.pid)) continue;
        const key = [a.name, b.name].sort().join('|');
        if (!notSame[key]) out.push({ a, b, key });
      }
    return out;
  })();
  const [merging, setMerging] = useState(''); // the pair being merged right now
  const [dockNote, setDockNote] = useState(''); // a short "done" line under the card
  const [dockBad, setDockBad] = useState(''); // …or what went wrong
  const mergeTwins = async (keep: Person, drop: Person, key: string) => {
    setMerging(key);
    setErr('');
    try {
      await mergeTwinsNow(keep, drop);
    } finally {
      setMerging('');
    }
  };
  const mergeTwinsNow = async (keep: Person, drop: Person) => {
    const r = await fetch('/api/person/merge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, keep: { name: keep.name, years: keep.years }, drop: { name: drop.name, years: drop.years } }) });
    // Either way, show the family as it is saved now.
    const j = await fetch(`/api/chat?c=${convId}`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
    if (j?.conversation?.messages) setMessages(j.conversation.messages);
    setDockBad('');
    if (!r.ok) {
      setDockBad('That merge didn’t go through. Please try again, or use “Same person as…” on one of them in the tree.');
      return void setTimeout(() => setDockBad(''), 7000);
    }
    setDockNote(`Merged. ${keep.name} is now one person in your tree.`);
    setTimeout(() => setDockNote(''), 4000);
  };
  const canFindMore = nextAll.length + sideAll.length + retryAll.length > 0;
  const [findOpen, setFindOpen] = useState(false);
  // "Tell us what to change": a small chat that edits the tree, always showing what it will do before doing it.
  type TellPlan = { reply: string; actions: unknown[]; preview: { title: string; names: string[] }[] };
  const [tellOpen, setTellOpen] = useState(false);
  const [tellText, setTellText] = useState('');
  const [tellBusy, setTellBusy] = useState(false);
  const [tellLog, setTellLog] = useState<{ me?: string; plan?: TellPlan; done?: string }[]>([]);
  const tellAsk = async () => {
    const text = tellText.trim();
    if (text.length < 3 || tellBusy || !convId) return;
    setTellText('');
    setTellBusy(true);
    setTellLog((l) => [...l, { me: text }]);
    const plan = (await fetch('/api/command', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, text }) }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as TellPlan | null;
    setTellBusy(false);
    setTellLog((l) => [...l, plan ? { plan } : { done: 'We couldn’t read that just now. Please try again.' }]);
  };
  const tellDo = async (i: number, plan: TellPlan) => {
    if (tellBusy || !convId) return;
    setTellBusy(true);
    const r = await fetch('/api/command', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, actions: plan.actions, apply: true }) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r) {
      const j = await fetch(`/api/chat?c=${convId}`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
      if (j?.conversation?.messages) setMessages(j.conversation.messages);
    }
    setTellBusy(false);
    if (r?.pictures) {
      // More pictures were asked for: the picture search starts again and its progress shows under the card.
      huntFor.current = null;
      setHuntTick((t) => t + 1);
    }
    if (r?.search?.length) {
      const list = family.filter((p) => (r.search as string[]).includes(p.name));
      if (list.length) {
        setTellOpen(false);
        searchMany(list);
      }
    }
    setTellLog((l) => l.map((x, k) => (k === i ? { done: r ? `${r.pictures ? `Looking for pictures of ${r.pictures} ${r.pictures === 1 ? 'person' : 'people'} now. They’ll come up on the card for you to approve as they’re found; you can close this. ` : ''}${r.search?.length ? `Searching ${r.search.length} ${r.search.length === 1 ? 'person' : 'people'} now. ` : ''}Done. ${r.removed ? `${r.removed} ${r.removed === 1 ? 'person' : 'people'} removed. ` : ''}${r.changed ? `${r.changed} ${r.changed === 1 ? 'change' : 'changes'} made. ` : ''}Your tree now has ${r.people} people.` : 'That didn’t go through. Please try again.' } : x)));
  };
  // "See the history": first a clear check of where things stand, then a screen of its own while it is built.
  const [builder, setBuilder] = useState<null | 'check' | 'building'>(null);
  const seeHistory = () => setBuilder('check');
  const buildHistory = () => {
    setBuilder('building');
    setWant('doc');
  };
  // Everyone whose family hasn't been searched yet, direct line first; and the next batch to search at once.
  const searchNext = [...nextAll, ...sideAll].slice(0, Math.min(8, quota ? Math.max(0, quota.remaining) : 8));
  const searchMany = (list: Person[]) => {
    if (!list.length) return;
    setFindOpen(false);
    setBuilder(null);
    autoMisses.current = 0;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, undefined, list);
  };
  const searchPerson = (p: Person) => {
    setFindOpen(false);
    void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, undefined, p);
  };
  // Nobody waiting for a Yes or No: keep looking by ourselves, one person at a time, for as long as there are
  // searches and someone on the direct line left to look at. Stops after three in a row that find nobody,
  // so it never runs through the family's searches on dead ends.
  const autoMisses = useRef(0);
  const autoLast = useRef(0); // how many people were in the tree or waiting at the last automatic search
  const [autoNote, setAutoNote] = useState('');
  useEffect(() => {
    if (!convId || busy || !quota) return;
    if (!messages.length || messages[messages.length - 1].role !== 'assistant') return;
    const next = nextAll[0];
    if (!next || waitingAll.length || twins.length || quota.remaining <= 0 || (needsAccount && !account) || cutShort.length || want || history || builder) return;
    if (autoMisses.current >= 3) return;
    // A tree rebuilt from the family's own research is never searched unless they ask.
    if (family.length > 0 && family.every((p) => p.manual)) return;
    const t = setTimeout(() => {
      autoMisses.current++; // counted as a miss until it finds someone (reset below)
      setAutoNote(`Nobody is waiting for a Yes or No, so we’re looking further: ${next.name}’s parents. This uses one search.`);
      void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, undefined, next);
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convId, messages.length, busy, quota?.remaining, waitingAll.length, twins.length, want, !!history, builder]);
  useEffect(() => {
    if (waitingAll.length > 0) autoMisses.current = 0; // it found people: carry on next time
    void autoLast;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingAll.length]);
  const treeView = () => (
                  <FamilyTree people={family} pending={treePending} focus={!out && !treeSel ? cur?.c : null} onPick={(c) => { const hit = waitingAll.find((x) => nameKey(x.c.name, x.c.years) === nameKey(c.name, c.years)); if (hit) setFocusId(hit.id); }} onSelect={setTreeSel} busy={busy}
                    onLink={async (who, rel, of) => {
                      const r = await fetch('/api/person', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, name: who.name, years: who.years, link: { rel, of } }) });
                      if (!r.ok) return setErr((await r.json().catch(() => ({}))).error || 'Couldn’t save that. Please try again.');
                      await load(convId);
                    }} onAdd={(q, who) => { setTreeOpen(false); setAddFallback({ ...who, q }); void send(q); }}
                    onAddManual={(who) => { setTreeOpen(false); setAddFallback(null); void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, [who]); }} onEdit={(p) => setEditing({ person: p })}
                    onAgain={(p) => { setTreeOpen(false); void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, undefined, p); }}
                    onMerge={async (keep, drop) => {
                      const r = await fetch('/api/person/merge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, keep: { name: keep.name, years: keep.years }, drop: { name: drop.name, years: drop.years } }) });
                      if (!r.ok) return setErr((await r.json().catch(() => ({}))).error || 'Couldn’t merge them — please try again.');
                      await load(convId);
                    }}
                  />
  );
  const [nudge, setNudge] = useState('');
  // People whose search in the last round failed outright (shown with a "Search again" button).
  const cutShort: Person[] = (() => {
    const last = messages[messages.length - 1];
    const asked = messages[messages.length - 2];
    if (!last || last.role !== 'assistant' || !/search didn’t finish/.test(last.content) || !asked) return [];
    const kept = asked.batch?.kept || (asked.pick ? [asked.pick] : []);
    const failedLines = last.content.split('\n').filter((l) => l.includes('cut short'));
    return kept.filter((p) => !p.living && failedLines.some((l) => l.includes(p.name) || l.includes(p.name.split(/[\s,]+/)[0])));
  })();
  // Someone added from the tree whose search is running: if no record fits, they can be added as typed.
  const [addFallback, setAddFallback] = useState<null | (ManualPerson & { q: string })>(null);
  // "The family you know": parents and grandparents typed in by the family (asked once, after the first Yes).
  const [knownAsked, setKnownAsked] = useState(true);
  useEffect(() => {
    try {
      setKnownAsked(!!convId && localStorage.getItem(`gyh_known_${convId}`) === '1');
    } catch {}
  }, [convId]);
  const dismissKnown = () => {
    setKnownAsked(true);
    try {
      if (convId) localStorage.setItem(`gyh_known_${convId}`, '1');
    } catch {}
  };
  // "Do you have a photo of …?" — asked once per family, after the first Yes.
  const [photoAsked, setPhotoAsked] = useState(true);
  useEffect(() => {
    try {
      setPhotoAsked(!!convId && localStorage.getItem(`gyh_photo_${convId}`) === '1');
    } catch {}
  }, [convId]);
  const dismissPhoto = () => {
    setPhotoAsked(true);
    try {
      if (convId) localStorage.setItem(`gyh_photo_${convId}`, '1');
    } catch {}
  };
  const noneOfThese = () => {
    setNudge('None of these? Tell us one more name. A parent, brother, sister or child often leads us to the rest of the family.');
    setTimeout(() => box.current?.focus(), 350);
  };
  useEffect(() => {
    if (!resend || busy || convId !== resend.id || !messages.length) return;
    const text = resend.text;
    setResend(null);
    void send(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resend, convId, busy, messages.length]);
  // "Edit": fix a detail on a card (counts as Yes) or on someone already in the tree.
  const [editing, setEditing] = useState<null | { key?: string; person: { name: string; years?: string; details?: string; birth_place?: string } }>(null);
  const saveEdit = async (f: Facts) => {
    const ed = editing;
    setEditing(null);
    if (!ed) return;
    if (ed.key) {
      const [m, n] = ed.key.split(':').map(Number);
      cardEdits.current[ed.key] = f;
      // Decide on the corrected person: someone off the direct line is added without a search, as on the card itself.
      const base = personAt(ed.key);
      const fixed = base ? applyFacts(base, f) : undefined;
      if (fixed && isSidePerson(fixed, family, waitingAll.map((x) => x.c))) sideKeys.current[ed.key] = 'side';
      else if (out) sideKeys.current[ed.key] = 'hold';
      else delete sideKeys.current[ed.key];
      decideFor(m)([n], 'keep');
      return;
    }
    const r = await fetch('/api/person', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, name: ed.person.name, years: ed.person.years, edits: f }) });
    if (!r.ok) return setErr((await r.json().catch(() => ({}))).error || 'Couldn’t save that — please try again.');
    await load(convId);
  };
  const [choose, setChoose] = useState<null | 'film' | 'docs'>(null); // "Choose what to download" sheet
  const [invited, setInvited] = useState(false); // arrived from a relative's shared history
  const [shareLink, setShareLink] = useState<null | { url: string; title: string; includeLiving?: boolean; living?: number; collabUrl?: string | null; owner?: boolean; collaborators?: number }>(null);
  const [sharing, setSharing] = useState(false);
  async function shareFamily() {
    if (!convId || sharing) return;
    setSharing(true);
    try {
      if (!owns(quota?.purchases, 'share') && !(await buyProduct('share'))) return;
      const r = await fetch('/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId }) });
      const j = await r.json().catch(() => ({}));
      if (j.url) setShareLink({ url: j.url, title: j.title, includeLiving: j.includeLiving, living: j.living, collabUrl: j.collabUrl, owner: j.owner, collaborators: j.collaborators });
      else setErr(j.error === 'share_locked' ? 'Unlock sharing to get your family link.' : j.error || 'Sharing is unavailable right now.');
    } finally {
      setSharing(false);
    }
  }
  // The video preview is free for now (a 99¢ "generate" step may come back for a full 5-minute film).
  const FILM_FEE = false;
  async function openVideo(person?: string) {
    if (FILM_FEE && !owns(quota?.purchases, 'video_preview')) {
      const ok = await buyProduct('video_preview');
      if (!ok) return;
    }
    if (out || !revealed || newSinceReveal) setWant('video');
    else setHistory({ kind: 'video', person });
  }
  const milestone = (_sheet: boolean) => (
    <MilestoneCard
      people={family.length}
      found={foundTotal}
      stories={storyTotal}
      extra={!!quota?.bought}
      free={quota?.free || 20}
      waiting={Object.values(taps).filter((v) => v === 'keep').length + openPeople}
      busy={busy}
      wanted={want}
      testMode={!paymentsLive}
      onClose={undefined}
      onRead={seeHistory}
      onWatch={() => void openVideo()}
      filmOwned={!FILM_FEE || owns(quota?.purchases, 'video_preview')}
      onMore={(p) => void buyProduct(p)}
      onShare={() => void shareFamily()}
      shareOwned={owns(quota?.purchases, 'share')}
    />
  );

  // The chat box: inside the home hero (hero=true) or under the conversation.
  const composer = (hero: boolean) => (
<div className={busy ? 'hidden' : hero ? '' : 'pt-4 pb-4 mt-6'}>
        {err && <p className={`text-base mb-2 ${hero ? "text-rose" : "text-crimson text-center"}`}>{err}</p>}
      {!hero && addFallback && !busy && (() => {
        const f = addFallback;
        const first = (t: string) => t.trim().split(/\s+/)[0].toLowerCase();
        const asked = [...messages].reverse().find((m) => m.role === 'user');
        const inTree = family.some((p) => (p.rel || '').toLowerCase() === f.rel && (p.of || '').toLowerCase() === f.of.toLowerCase() && first(p.name) === first(f.name));
        if (inTree || !asked || asked.content !== f.q || messages[messages.length - 1]?.role !== 'assistant') return null;
        return (
          <div className="mb-3 rounded-lg border border-line bg-raised p-4 g-in">
            <p className="font-display text-[18px] leading-snug text-ink">None of these is the right {f.name}?</p>
            <p className="mt-1 text-sm text-muted">Add {f.name} to your tree as you know them. No search is used, and you can search for them again later from the tree.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => { setAddFallback(null); void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, [{ ...f, nosearch: true }]); }} className="px-4 py-2.5 rounded bg-wine text-cream text-sm font-bold">Add {f.name} myself</button>
              <button onClick={() => setAddFallback(null)} className="px-3 py-2.5 text-sm text-muted underline">No thanks</button>
            </div>
          </div>
        );
      })()}
      {!hero && nudge && <p className="font-display text-[18px] leading-[28px] text-ink mb-3 g-in">{nudge}</p>}
        {(needsAccount && !account && !gateOpen) || (authMode && !gateOpen) ? (
          <AccountCard
            mode={authMode || 'signup'}
            gated={needsAccount && !account}
            onMode={setAuthMode}
            onDone={async (email) => {
              // Signing in on purpose (not mid-search) lands on your family home to pick up where you left off.
              if (authMode === 'signin' && !(needsAccount && !account)) return void (window.location.href = '/account');
              setAccount(email);
              setNeedsAccount(false);
              setAuthMode(null);
              setErr('');
              await load(convId);
            }}
            onCancel={needsAccount && !account ? undefined : () => setAuthMode(null)}
          />
        ) : out ? (
          null
        ) : (
          <div>
          {hero && <label htmlFor="gyh-box" className="block font-semibold text-[18px] leading-[26px] text-cream mb-2.5">Tell us as much as you know about an older relative</label>}
          <div className={`rounded-md border transition ${hero ? 'bg-cream border-cream focus-within:outline focus-within:outline-2 focus-within:outline-rose' : 'bg-white border-line focus-within:border-wine'} pl-3 pr-2.5 pt-3 pb-2.5`}>
            <textarea
              id="gyh-box"
              ref={box}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={hero ? 3 : 2}
              placeholder={empty ? 'For example: my grandfather, Harold Woodhouse, born in Orizaba, Mexico' : lastCandidates?.length ? 'Add more details or ask a question…' : 'Ask or tell us more…'}
              className="w-full resize-none bg-transparent pl-9 pr-1 text-[17px] leading-[24px] font-sans text-ink placeholder:text-muted focus:outline-none"
              disabled={busy}
              aria-label="Your message"
            />
            <div className="flex items-center justify-between -mt-7">
              <button
                onClick={() => fileInput.current?.click()}
                disabled={busy}
                className="w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-wine hover:bg-wine/10 disabled:opacity-40"
                aria-label="Add a photo or file"
                title="Add a photo or file"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8A2340" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
              </button>
              <button
                onClick={() => void send()}
                disabled={busy || !draft.trim()}
                className={`w-11 h-11 rounded-full flex items-center justify-center transition ${draft.trim() ? 'bg-wine text-cream hover:bg-winehover' : 'bg-goldlight text-ink'}`}
                aria-label="Send"
              >
                {busy ? (
                  <span className="w-3 h-3 rounded-sm bg-current" />
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
                )}
              </button>
            </div>
          </div>
          <div className={`mt-2.5 text-[14px] leading-[20px] ${hero ? 'text-goldlight' : 'text-muted text-center'}`}>
            <p>{quota ? `${quota.remaining} of ${quota.limit} searches left in this family` : `${FREE_PEOPLE} of ${FREE_PEOPLE} searches left in this family`}</p>
            <p>A question counts as one.{hero ? '' : ' Tap + to add a photo, document or a picture of your family tree.'}</p>
            {hero && (
              <p className="mt-2 text-cream">
                <button type="button" onClick={() => fileInput.current?.click()} className="underline font-semibold">Have photos, a picture of a family tree or a GEDCOM export?</button> Add them with the + button. They help us find the right people and make a better film.
              </p>
            )}
            {hero && convs.length > 0 && (
              <button onClick={() => openConversation(convs[0].id)} className="mt-3 block w-full max-w-full h-12 rounded-lg border border-lilac text-cream font-semibold text-[15px] text-center px-3 overflow-hidden text-ellipsis whitespace-nowrap">
                Continue your family ›
              </button>
            )}
          </div>
          </div>
        )}
      </div>
  );

  return (
    <div
      className="min-h-screen flex flex-col"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        void uploadFiles(e.dataTransfer.files);
      }}
    >
      <input ref={fileInput} type="file" multiple accept={UPLOAD_ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) void uploadFiles(e.target.files); e.target.value = ''; }} />
      {dragging && (
        <div className="fixed inset-0 z-[60] bg-plum/90 border-4 border-dashed border-goldlight flex flex-col items-center justify-center text-center p-8 pointer-events-none">
          <div className="text-6xl mb-4">📂</div>
          <p className="font-display text-3xl text-goldlight font-semibold">Drop your files here</p>
          <p className="text-xl text-ivory/90 mt-2">Photos, documents, family trees — I’ll read every name, date and place.</p>
        </div>
      )}
      {betaOpen && (
        <BetaPanel onClose={() => setBetaOpen(false)}>
          {modelPicker && tiers.length > 0 && (
            <ModelPicker
              tiers={tiers}
              value={tier}
              onChange={(t) => {
                setTier(t);
                try { localStorage.setItem('gyh_tier', t); } catch {}
              }}
              disabled={busy}
            />
          )}
        </BetaPanel>
      )}
      {/* Header (Figma: dark bar, wordmark, links; ☰ opens the full-screen menu) */}
      <header className="relative sm:sticky top-0 z-40 bg-ink text-cream border-b border-lilac/40">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-10 h-16 flex items-center justify-between gap-3">
          <button onClick={() => openConversation(null)} aria-label="Pastworthy home" className="shrink-0">
            <Wordmark tone="light" size={26} />
          </button>
          <nav className="flex items-center gap-1 sm:gap-6 text-[15px]">
            <a href="/?stay=1#how" className="hidden md:inline hover:text-rose">How it works</a>
            <a href="/pricing" className="hidden md:inline hover:text-rose">Prices</a>
            {account ? (
              <a href="/account" className="hidden md:flex items-center gap-2 hover:text-rose" title={`Signed in as ${account}`} aria-label="Your account">
                {accountLook.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={accountLook.photo} alt="" className="w-8 h-8 rounded-full object-cover border border-goldlight" />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-wine text-cream font-display font-semibold flex items-center justify-center">{(accountLook.name || account)[0]?.toUpperCase()}</span>
                )}
                <span className="max-w-[12rem] truncate">{accountLook.name || 'My books'}</span>
              </a>
            ) : (
              <button onClick={() => setAuthMode('signin')} className="hidden md:inline font-semibold hover:text-rose">Sign in</button>
            )}
            <button onClick={() => setSidebar(true)} className="w-11 h-11 -mr-2 flex items-center justify-center" aria-label="Menu">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FAF5EC" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
          </nav>
        </div>
      </header>
      {sidebar && (
        <div className="fixed inset-0 z-50 bg-ink text-cream flex flex-col g-in" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="max-w-[1200px] w-full mx-auto px-5 sm:px-10 h-16 flex items-center justify-between shrink-0">
            <Wordmark tone="light" size={26} />
            <button onClick={() => setSidebar(false)} className="w-11 h-11 -mr-2 flex items-center justify-center" aria-label="Close menu">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FAF5EC" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto max-w-[1200px] w-full mx-auto px-5 sm:px-10">
            <nav className="font-display font-semibold text-[26px]">
              <a href="/?stay=1#how" onClick={() => setSidebar(false)} className="block py-3.5 border-b border-goldlight/40">How it works</a>
              <a href="/pricing" className="block py-3.5 border-b border-goldlight/40">Prices</a>
              {account ? (
                <a href="/account" className="block py-3.5 border-b border-goldlight/40">My books</a>
              ) : (
                <button onClick={() => (setSidebar(false), setAuthMode('signin'))} className="block w-full text-left py-3.5 border-b border-goldlight/40">Sign in</button>
              )}
            </nav>
            {convs.length > 0 && (
              <div className="mt-8">
                <p className="font-mono text-[13px] tracking-[0.35em] uppercase text-goldlight mb-2">Your families</p>
                {convs.map((c) => (
                  <button key={c.id} onClick={() => (setSidebar(false), openConversation(c.id))} className={`block w-full text-left py-3 border-b border-goldlight/20 ${c.id === convId ? 'text-rose' : 'text-cream'}`}>
                    <span className="line-clamp-1">{c.title || 'Untitled family'}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="mt-8 space-y-3 text-[15px] text-goldlight pb-6">
              <button onClick={() => (setSidebar(false), fileInput.current?.click())} className="block hover:text-cream">Upload photos, documents or a family tree</button>
              {testBypass && <button onClick={() => (setSidebar(false), setBetaOpen(true))} className="block hover:text-cream">Beta tools — model, start over</button>}
              {account && (
                <>
                  <p className="text-goldlight/70">Signed in as {account}</p>
                  <button
                    onClick={async () => {
                      await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signout' }) });
                      window.location.href = '/';
                    }}
                    className="block font-semibold text-cream"
                  >
                    Sign out
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="max-w-[1200px] w-full mx-auto px-5 sm:px-10 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shrink-0">
            <button onClick={() => (setSidebar(false), openConversation(null))} className="w-full h-14 rounded bg-wine hover:bg-winehover text-cream font-semibold text-[17px]">
              Grow my family tree
            </button>
          </div>
        </div>
      )}
      <div className="flex-1 w-full flex">
        {/* Thread */}
        {empty && !messages.length ? (
          <Landing composer={composer(true)} invited={invited} onUpload={(files, root) => void importResearch(files, root)} working={importing || (uploading.length ? 'Reading your files…' : '')} problem={err} />
        ) : (
        <main className={`flex-1 min-w-0 max-w-3xl mx-auto w-full px-4 py-3 sm:py-6 flex flex-col ${ws ? 'bg-ink' : ''}`}>

          {(family.length > 0 || foundTotal > 0) && (
            <div className="sticky top-0 sm:top-16 z-20 w-full rounded-lg overflow-hidden bg-cream text-ink border border-lilac/70 shadow-[0_10px_30px_rgba(0,0,0,0.45)]">
              {/* A famous family or a fictional one is labelled as such, always in view. */}
              {(() => {
                const sub = messages.find((m) => m.subject)?.subject;
                if (!sub || sub.kind === 'family') return null;
                return (
                  <p className="bg-wine text-cream px-3 py-1.5 text-center font-mono text-[11px] leading-[15px] tracking-[0.12em] uppercase">
                    {sub.kind === 'fiction' ? `For fun · a fictional family${sub.work ? ` from ${sub.work}` : ''}` : `A famous family · from public sources`}
                  </p>
                );
              })()}
              {/* The counts, always in view: generations, people found, confirmed, stories. */}
              <div className="bg-ink text-cream px-1 py-1.5 grid grid-cols-5 gap-0.5 text-center border-b border-lilac/50">
                {[
                  { n: gens, t: gens === 1 ? 'gen.' : 'gens.' },
                  { n: foundTotal, t: 'found' },
                  { n: confirmedCount, t: 'confirmed' },
                  { n: storyTotal, t: storyTotal === 1 ? 'story' : 'stories' },
                  { n: photoTotal, t: photoTotal === 1 ? 'photo' : 'photos' },
                ].map((x) => (
                  <span key={x.t} className="min-w-0 leading-none">
                    <strong className="block font-display font-semibold text-[18px] leading-[20px]">{x.n}</strong>
                    <span className="block mt-0.5 font-mono text-[9px] tracking-[0.1em] uppercase text-ivory/70 truncate">{x.t}</span>
                  </span>
                ))}
              </div>
              {(() => {
                const face = (img?: string, spin = false) => (
                  <span className="relative shrink-0 w-14 h-14 rounded-full bg-raised border border-line overflow-hidden flex items-center justify-center">
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={img} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')} />
                    ) : (
                      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#54445E" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
                        <circle cx="12" cy="8.5" r="4" />
                        <path d="M4 20.5c1.2-4 4.3-6 8-6s6.8 2 8 6" />
                      </svg>
                    )}
                    {spin && <span className="absolute inset-0 rounded-full border-[3px] border-wine/20 border-t-wine animate-spin" aria-hidden />}
                  </span>
                );
                const no = 'h-11 rounded-lg border border-lilac text-ink font-semibold text-[16px] flex items-center justify-center gap-1.5';
                const yes = 'h-11 rounded-lg bg-wine hover:bg-winehover text-cream font-semibold text-[16px] flex items-center justify-center gap-1.5';
                const skip = 'h-11 px-3 rounded-lg text-muted font-semibold text-[15px]';
                const doneN = researching.filter((r) => r.state === 'done' || r.state === 'error').length;
                const foundN = researching.reduce((n, r) => n + (r.found || 0), 0);
                const line = busy && (
                  // The search carries on underneath while the family keeps answering.
                  <div className="px-3 py-2 bg-ink text-ivory/85 text-[13px] leading-[18px]" aria-live="polite">
                    <p className="flex items-center gap-2">
                      <span className="shrink-0 w-3 h-3 rounded-full border-2 border-goldlight/30 border-t-goldlight animate-spin" aria-hidden />
                      <span className="truncate">{searchSummary(researching, status)}</span>
                    </p>
                    {researching.length > 0 && (
                      <p className="pl-5 text-ivory/60 truncate">
                        {doneN} of {researching.length} searched{foundN ? ` · ${foundN} ${foundN === 1 ? 'relative' : 'relatives'} found so far` : ''}
                      </p>
                    )}
                  </div>
                );
                // 1. Someone to confirm.
                // (Two entries that look like one person are settled first, so nobody is searched twice.)
                if (cur && !(twins.length && !busy)) {
                  const c = cur.c;
                  const side = sideOf(c);
                  // Out of searches: they can still be added to the tree now and searched later.
                  const later = out && !side;
                  const step = (d: number) => setFocusId(waitingAll[(curIdx + d + waitingAll.length) % waitingAll.length].id);
                  return (
                    <>
                      <div className="p-3" aria-live="polite">
                        <div className="flex gap-3">
                          {face(c.image)}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="font-display font-semibold text-[18px] leading-[23px] truncate">{c.name}</p>
                              <span className="shrink-0 text-[13px] text-muted tabular-nums">{curIdx + 1} of {waitingAll.length}</span>
                            </div>
                            <p className="text-[14px] leading-[19px] text-wine font-semibold truncate">{c.relation || 'Found in the records'}</p>
                            <p className={`text-[13px] leading-[18px] text-muted ${dockMore ? '' : 'line-clamp-1'}`}>{[c.years, c.details].filter(Boolean).join(' · ') || 'No other details found yet.'}</p>
                          </div>
                        </div>
                        {dockMore && (
                          <div className="mt-2 text-[13px] leading-[18px] text-ink space-y-1.5">
                            <p className="text-muted">{matchReason(c).text}</p>
                            {side && <p><strong className="font-semibold">Not on your direct line.</strong> Adding them stops there: their own family is not searched and no search is used.</p>}
                            {later && <p><strong className="font-semibold">You’re out of searches.</strong> Add puts them in your tree now; their family is searched when you have more.</p>}
                            <div className="flex flex-wrap gap-x-4 gap-y-1 font-semibold text-wine">
                              {later ? <button onClick={() => document.getElementById('gyh-limit')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>Get more searches</button> : side ? <button onClick={() => decideCur('keep')}>Search their family too (1 search)</button> : <button onClick={() => decideCur('only')}>Add, but don’t search further</button>}
                              {c.source && <a href={c.source} target="_blank" rel="noopener noreferrer" className="underline">See the record</a>}
                            </div>
                          </div>
                        )}
                        <div className="mt-2.5 grid grid-cols-[1fr_1fr_auto] gap-2">
                          <button onClick={() => decideCur('remove')} aria-label={`No, ${c.name} is not my family`} className={no}><span aria-hidden>✕</span> No</button>
                          <button onClick={() => decideCur(side ? 'only' : later ? 'hold' : 'keep')} aria-label={`Yes, ${c.name} is my family`} className={yes}><span aria-hidden>✓</span> {side || later ? 'Add' : 'Yes'}</button>
                          <button onClick={() => step(1)} disabled={waitingAll.length < 2} className={`${skip} disabled:opacity-30`}>Skip ›</button>
                        </div>
                        <div className="mt-3 flex items-center gap-2 text-[14px] font-semibold text-wine">
                          {!cur.id.startsWith('live:') && (
                            <button onClick={() => setEditing({ key: cur.id, person: c })} className="h-9 px-3 rounded-lg border border-wine/50 flex items-center gap-1.5" aria-label={`Edit ${c.name}`}>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                              Edit
                            </button>
                          )}
                          <button onClick={() => setDockMore((m) => !m)} aria-expanded={dockMore} className="h-9 px-2">{dockMore ? 'Less ▴' : 'More ▾'}</button>
                          <span className="flex-1" />
                          {later ? <button onClick={() => document.getElementById('gyh-limit')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>Out of searches · Get more</button> : confirmableAll > 1 && <button onClick={confirmAll}>Yes to all {confirmableAll}</button>}
                        </div>
                      </div>
                      {line}
                    </>
                  );
                }
                // 2. Two entries that look like one person.
                if (twins.length && !busy) {
                  const { a, b, key } = twins[0];
                  const working = merging === key;
                  const richer = (p: Person) => (/\d{4}/.test(p.years || '') ? 100 : 0) + normName(p.name).length;
                  const [keep, drop] = richer(a) >= richer(b) ? [a, b] : [b, a];
                  return (
                    <div className="p-3" aria-live="polite">
                      <div className="flex gap-3">
                        {face(undefined, working)}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="font-display font-semibold text-[18px] leading-[23px]">{working ? 'Merging…' : 'Same person?'}</p>
                            {twins.length > 1 && <span className="shrink-0 text-[13px] text-muted">{twins.length} to check</span>}
                          </div>
                          <p className="text-[14px] leading-[19px] text-ink"><strong className="font-semibold">{a.name}</strong> and <strong className="font-semibold">{b.name}</strong></p>
                          <p className="text-[13px] leading-[18px] text-muted truncate">Both listed as {(a.rel || '').toLowerCase()} of {a.of}.</p>
                        </div>
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <button disabled={working} onClick={() => { const n = { ...notSame, [key]: true as const }; setNotSame(n); try { localStorage.setItem('pw-not-same', JSON.stringify(n)); } catch {} }} className={`${no} disabled:opacity-40`}>Different people</button>
                        <button disabled={working} onClick={() => void mergeTwins(keep, drop, key)} className={`${yes} disabled:opacity-80`}>
                          {working && <span className="w-4 h-4 rounded-full border-2 border-cream/40 border-t-cream animate-spin" aria-hidden />}
                          {working ? 'Merging…' : 'Yes, merge'}
                        </button>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-[18px] text-muted" aria-live="polite">
                        {working ? `Combining the two entries and their stories under “${keep.name}”…` : `They will be kept as “${keep.name}”. You can change the name afterwards with Fix a detail.`}
                      </p>
                    </div>
                  );
                }
                // 3. A picture to confirm: a photo of the person, or a period picture of where they lived.
                if (photosToCheck.length) {
                  const { name, m } = photosToCheck[0];
                  const portrait = m.kind === 'portrait';
                  const keepAll = () => answerPhotos(photosToCheck.map((x) => ({ url: x.m.url, verdict: 'yes' as const })));
                  return (
                    <>
                      <div className="p-3" aria-live="polite">
                        <div className="flex gap-3">
                          <button onClick={() => setDockMore((x) => !x)} aria-label="Show the picture larger" className="shrink-0 w-20 h-20 rounded-lg bg-raised border border-line overflow-hidden">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img key={m.url} src={m.url} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={() => setPhotoGone((g) => ({ ...g, [m.url]: true }))} />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="font-display font-semibold text-[18px] leading-[23px] line-clamp-2">{portrait ? `Is this ${name}?` : `Keep this picture for ${name.split(/\s+/)[0]}?`}</p>
                              <span className="shrink-0 text-[13px] text-muted">{photosToCheck.length} to check</span>
                            </div>
                            <p className={`text-[13px] leading-[18px] text-muted ${dockMore ? '' : 'line-clamp-2'}`}>{m.caption || 'A picture the search found.'}</p>
                          </div>
                        </div>
                        {dockMore && (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={m.url} alt={`Picture found for ${name}`} referrerPolicy="no-referrer" className="mt-2 w-full max-h-64 object-contain rounded bg-raised" />
                            {m.page && <a href={m.page} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[13px] text-wine underline">See where this picture is from</a>}
                          </>
                        )}
                        <div className="mt-2.5 grid grid-cols-2 gap-2">
                          <button onClick={() => answerPhoto(m.url, 'no')} className={no}><span aria-hidden>✕</span> {portrait ? 'Not them' : 'Remove'}</button>
                          <button onClick={() => answerPhoto(m.url, 'yes')} className={yes}><span aria-hidden>✓</span> {portrait ? 'That’s them' : 'Keep'}</button>
                        </div>
                        {portrait && (
                          <button onClick={() => answerPhoto(m.url, 'story')} className="mt-2 w-full h-10 rounded-lg border border-line text-ink font-semibold text-[14px]">
                            Not a picture of them, but keep it in their story
                          </button>
                        )}
                        <div className="mt-2 flex items-center justify-between text-[13px] font-semibold text-wine">
                          <button onClick={() => setDockMore((x) => !x)}>{dockMore ? 'Smaller ▴' : 'See it larger ▾'}</button>
                          {photosToCheck.length > 1 && <button onClick={keepAll}>Keep all {photosToCheck.length}</button>}
                        </div>
                      </div>
                      {line}
                    </>
                  );
                }
                // 3. Nothing to confirm: say what is happening, or what comes next.
                const active = researching.find((r) => r.state === 'searching' || r.state === 'archive');
                const row = (title: string, sub: string, action?: React.ReactNode, spin = false) => (
                  <div className="p-3" aria-live="polite">
                    <div className="flex items-center gap-3">
                      {face(undefined, spin)}
                      <div className="min-w-0 flex-1">
                        <p className="font-display font-semibold text-[18px] leading-[23px]">{title}</p>
                        <p className="text-[13px] leading-[18px] text-muted line-clamp-2">{sub}</p>
                      </div>
                    </div>
                    {action && <div className="mt-2.5 flex gap-2">{action}</div>}
                  </div>
                );
                const storyBtn = <button onClick={seeHistory} className={`${no} flex-1`}>See the history</button>;
                // Writing the life stories (after "See the history"): say so, it is not a search.
                const writing = busy && researching.some((r) => /story/i.test(r.text || ''));
                if (writing) {
                  const doneW = researching.filter((r) => r.state === 'done' || r.state === 'error').length;
                  const nowW = researching.filter((r) => r.state === 'searching').map((r) => r.name.split(/\s+/)[0]).slice(0, 3).join(', ');
                  return row('Writing your family’s history', `${doneW} of ${researching.length} life stories ready${nowW ? ` · writing ${nowW}` : ''}. It opens by itself when they’re done.`, undefined, true);
                }
                if (busy)
                  return row(
                    active ? `Searching ${active.name}` : searchingNames.length ? `Searching ${searchingNames[0]}${searchingNames.length > 1 ? ` and ${searchingNames.length - 1} more` : ''}` : family.length ? 'Searching for new relatives' : 'Searching for relatives',
                    (active?.text || status || 'Opening the records…') + (researching.length > 1 ? ` · ${researching.filter((r) => r.state === 'done' || r.state === 'error').length} of ${researching.length} searched` : ''),
                    undefined,
                    true,
                  );
                if (cutShort.length)
                  return row(`The search for ${cutShort[0].name} didn’t finish`, 'It wasn’t counted. Run it again to look for their parents, spouse and children.', <button onClick={() => void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, undefined, cutShort[0])} className={`${yes} flex-1`}>Search again</button>);
                if (out)
                  return row(
                    waitingCount ? `${waitingCount} more ${waitingCount === 1 ? 'relative is' : 'relatives are'} waiting` : 'You’ve used your searches',
                    'There are more people we can research and add to your tree.',
                    <>
                      <button onClick={() => document.getElementById('gyh-limit')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} className={`${yes} flex-1`}>Get more searches</button>
                      {storyTotal > 0 && storyBtn}
                    </>,
                  );
                const moreBtn = (label: string, main = false) => <button onClick={() => setFindOpen(true)} className={`${main ? yes : no} flex-1 px-2`}>{label}</button>;
                const left = quota ? `${quota.remaining} ${quota.remaining === 1 ? 'search' : 'searches'} left` : '';
                if (family.length < STORY_AT && canFindMore)
                  return row(
                    'Nobody waiting to confirm',
                    `${family.length} of ${STORY_AT} people. Search further to find more. ${left}`,
                    <>
                      {nextToSearch.length > 0 ? (
                        <button onClick={() => searchPerson(nextToSearch[0])} className={`${yes} flex-1 min-w-0 px-2 text-[14px] leading-[17px]`}>Find {nextToSearch[0].name.split(/\s+/)[0]}’s parents</button>
                      ) : (
                        moreBtn('Find more relatives', true)
                      )}
                      {nextToSearch.length > 0 ? moreBtn('Other options') : storyTotal > 0 && storyBtn}
                    </>,
                  );
                // The story can be told, but there is almost always more family to find: offer both.
                if (canFindMore)
                  return row(
                    'Your story is ready',
                    `${family.length} people so far. You can keep finding relatives. ${left}`,
                    <>
                      <button onClick={seeHistory} className={`${yes} flex-1`}>See the history</button>
                      {moreBtn('Find more relatives')}
                    </>,
                  );
                return row('Everyone in your tree has been searched', 'Add a name you know to go further, or read the story.', <><button onClick={seeHistory} className={`${yes} flex-1`}>See the history</button>{moreBtn('Add someone')}</>);
              })()}
              {photoHunt && (
                <p className="px-3 py-1.5 bg-ink text-ivory/85 text-[13px] leading-[18px] flex items-center gap-2" role="status">
                  {photoHunt.left > 0 && <span className="shrink-0 w-3 h-3 rounded-full border-2 border-goldlight/30 border-t-goldlight animate-spin" aria-hidden />}
                  <span className="truncate">{photoHunt.left > 0 ? `Looking for photographs · ${photoHunt.found} found · ${photoHunt.left} ${photoHunt.left === 1 ? 'person' : 'people'} to go` : photoHunt.found ? `Found ${photoHunt.found} ${photoHunt.found === 1 ? 'photograph' : 'photographs'}` : 'No photographs found for these people yet'}</span>
                </p>
              )}
              {family.length >= 1 && (
                // Always within reach once there is enough for a history: read it, watch it, invite family, or tell us what to change.
                <div className={`grid ${ready ? 'grid-cols-4' : 'grid-cols-2'} border-t border-line bg-raised text-[12px] leading-[14px] font-semibold text-ink`}>
                  {[
                    ...(ready
                      ? [
                          { t: 'Get history', on: seeHistory, d: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Zm0 13a3 3 0 0 1 3-3h11' },
                          { t: 'Get video', on: () => void chooseFilms(), d: 'M4 6h12v12H4Zm12 4 4-2v8l-4-2' },
                        ]
                      : []),
                    { t: 'Invite', on: () => void shareFamily(), d: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 8v6M16 11h6' },
                    { t: 'Ask us', on: () => setTellOpen(true), d: 'M4 5h16v11H9l-5 4Z' },
                  ].map((x) => (
                    <button key={x.t} onClick={x.on} className="py-2 flex flex-col items-center gap-1 border-r last:border-r-0 border-line active:bg-line/60">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A2340" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={x.d} /></svg>
                      {x.t}
                    </button>
                  ))}
                </div>
              )}
              {dockBad && <p className="px-3 py-2 bg-wine text-cream text-[13px] leading-[18px]" role="alert">{dockBad}</p>}
              {dockNote && <p className="px-3 py-2 bg-[#2f5d3a] text-cream text-[13px] leading-[18px]" role="status">✓ {dockNote}</p>}
            </div>
          )}

          {/* No scroll anchoring here: when a card is decided it folds away and the next one rises into the same spot. */}
          <div className="space-y-8 flex-1 [overflow-anchor:none]">
            {/* At the free limit the card replaces the people list (it stays put while the history or video is prepared). */}
            {ws && (() => {
              const rootP = family.find((p) => (p.generation ?? 0) === 0) || family[0];
              const surname = rootP ? rootP.name.replace(/,.*$/, '').replace(/\s*\(.*?\)/g, '').trim().split(/\s+/).pop() : '';
              return (
                <>
                  {autoNote && busy && <p className="!mt-0 mb-3 rounded-lg bg-raised px-4 py-3 text-[15px] leading-[21px] text-ink" aria-live="polite">{autoNote}</p>}
                  <section id="gyh-tree" className="!mt-0 pt-4 pb-6 text-cream scroll-mt-56">
                    <h1 className="font-display font-semibold text-[22px] leading-[28px]">{surname ? `The ${surname} family` : 'Your family tree'}</h1>
                    <div className="overflow-x-auto">{treeView()}</div>
                  </section>
                  {/* A tapped person's panel (add a relative, fix, merge) slides up over the tree. */}
                  <div id="gyh-person-slot" className="fixed inset-x-0 bottom-0 z-30 max-h-[72vh] overflow-y-auto px-2 pb-2 empty:hidden [&>div]:max-w-3xl [&>div]:mx-auto [&>div]:shadow-[0_-10px_40px_rgba(0,0,0,0.6)]" />
                  {family.length > 0 && family.length <= 3 && !knownAsked && !busy && !treeSel && (
                    <KnownFamilyCard
                      root={rootP}
                      has={(rel, of) => {
                        // Already in the tree or waiting for a Yes; or the other parent's husband or wife is.
                        const all = [...family, ...waitingAll.map((x) => x.c)];
                        const is = (p: { rel?: string; of?: string }, r: string, o: string) => (p.rel || '').toLowerCase() === r && (p.of || '').toLowerCase() === o.toLowerCase();
                        if (all.some((p) => is(p, rel, of))) return true;
                        const otherParent = all.find((p) => is(p, rel === 'mother' ? 'father' : 'mother', of));
                        return !!otherParent && all.some((p) => ['wife', 'husband', 'spouse'].includes((p.rel || '').toLowerCase()) && (p.of || '').toLowerCase() === otherParent.name.toLowerCase());
                      }}
                      onSkip={dismissKnown}
                      onAdd={(list) => {
                        dismissKnown();
                        const allLiving = list.every((m) => m.living);
                        void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, list).then(() => {
                          if (allLiving) setNudge('Added to your tree. Living relatives stay private to your family. Tell us about someone who has passed away, a grandparent or great-grandparent, and we’ll search the records for them.');
                        });
                      }}
                    />
                  )}
                  {family.length > 0 && knownAsked && !photoAsked && !treeSel && !cur && (
                    <div className="g-in rounded-lg bg-raised px-4 pt-4 pb-2 flex flex-col gap-3">
                      <p className="font-display font-semibold text-[18px] leading-[24px]">Do you have a photo of {family[0].name.split(/\s+/)[0]}?</p>
                      <p className="text-[16px] leading-[22px] text-muted -mt-1">Or an old letter or certificate. We’ll add it to the story.</p>
                      <button onClick={() => (dismissPhoto(), fileInput.current?.click())} className="h-14 rounded-lg border border-wine text-ink font-semibold text-[16px] hover:bg-cream">Upload a photo or document</button>
                      <button onClick={dismissPhoto} className="h-11 text-wine font-semibold text-[16px]">Not now</button>
                    </div>
                  )}
                </>
              );
            })()}
            <div className={ws ? '-mx-4 px-4 pt-6 pb-4 bg-cream space-y-8 min-h-[30vh]' : 'space-y-8'}>
            {out && <div id="gyh-limit">{milestone(false)}</div>}
            {pairs.map(({ q, a, n, at }, i) => {
              if (at < homeAt) return null;
              const live = !a && i === pairs.length - 1 && busy;
              // The people an answer found are in the tree above, not in a list here.
              if (ws && (q.batch || q.pick)) return null;
              if (ws && a && (parseAnswer(a.content).candidates?.length || 0) > 0) return null;
              // Finding phase: a confirm round is just more people — no bubbles, headers or summaries.
              if (q.batch || q.pick) {
                const cands = a ? parseAnswer(a.content).candidates || [] : [];
                return (
                  <article key={i} data-turn={i} className="!mt-0 scroll-mt-28 sm:scroll-mt-44">
                    {live && liveFound.length > 0 && !out && <TapList candidates={liveFound} stateOf={liveState} onDecide={liveDecide} hint={false} />}
                    {live && (
                      <p className="mt-4 flex items-center gap-2 text-[15px] text-muted" aria-live="polite">
                        <span className="shrink-0 w-3.5 h-3.5 rounded-full border-2 border-line border-t-wine animate-spin" aria-hidden />
                        {liveFound.length ? 'Still searching. More people appear here as they are found.' : 'Searching. Each person appears here to confirm the moment they are found.'}
                      </p>
                    )}
                    {a && cands.length > 0 && !out && <TapList onEdit={(n, c) => setEditing({ key: `${messages.indexOf(a)}:${n}`, person: c })} onNone={noneOfThese} candidates={cands} stateOf={tapStateFor(messages.indexOf(a))} onDecide={decideFor(messages.indexOf(a))} hint={false} hide={hiddenIn.get(messages.indexOf(a))} />}
                  </article>
                );
              }
              return (
                <article key={i} data-turn={i} className="space-y-3 scroll-mt-28 sm:scroll-mt-44">
                  {q.uploads ? (
                    <div className="ml-auto max-w-[90%] sm:max-w-[80%] bg-plum text-ivory rounded-lg rounded-br-sm px-4 py-3 shadow">
                      <div className="text-xs font-display uppercase tracking-[0.2em] text-goldlight mb-1.5">📎 You uploaded {q.uploads.length} file{q.uploads.length === 1 ? '' : 's'}</div>
                      {q.uploads.some((u) => u.thumb && u.id) && (
                        <div className="flex flex-wrap gap-2 mb-2">
                          {q.uploads.filter((u) => u.thumb && u.id).map((u) => (
                            <a key={u.id} href={`/api/files/view?id=${u.id}&v=original`} target="_blank" rel="noopener noreferrer">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={`/api/files/view?id=${u.id}&v=thumb`} alt={u.title} className="w-20 h-20 object-cover rounded border border-goldlight/60" />
                            </a>
                          ))}
                        </div>
                      )}
                      <ul className="space-y-1">
                        {q.uploads.map((u, k) => (
                          <li key={k} className="text-base">
                            {fileIcon(u.kind)} {u.id ? <a href={`/api/files/view?id=${u.id}&v=original`} target="_blank" rel="noopener noreferrer" className="underline decoration-goldlight/50">{u.title}</a> : u.title}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    // No question box: the page is about the people found. A later question just gets
                    // a quiet one-line reminder above its answer.
                    q.content === '✨ Generate the stories' ? null : (
                      <div className="pt-3 flex justify-end"><p className="max-w-[85%] px-4 py-3 rounded-lg bg-raised text-[16px] leading-[24px] text-ink line-clamp-3">{q.content}</p></div>
                    )
                  )}
                  {a && (a.archive || i === 0) && (parseAnswer(a.content).candidates?.length || 0) > 0 ? (
                    // The first search / archive matches: just the people.
                    out ? null : (
                      <>
                        <TapList onEdit={(n, c) => setEditing({ key: `${messages.indexOf(a)}:${n}`, person: c })} onNone={noneOfThese} candidates={parseAnswer(a.content).candidates!} stateOf={tapStateFor(messages.indexOf(a))} onDecide={decideFor(messages.indexOf(a))} hide={hiddenIn.get(messages.indexOf(a))} />
                        {i === 0 && family.length > 0 && !knownAsked && !busy && (
                          <KnownFamilyCard
                            root={family.find((p) => (p.generation ?? 0) === 0) || family[0]}
                            has={(rel, of) => family.some((p) => (p.rel || '').toLowerCase() === rel && (p.of || '').toLowerCase() === of.toLowerCase())}
                            onSkip={dismissKnown}
                            onAdd={(list) => {
                              dismissKnown();
                              const allLiving = list.every((m) => m.living);
                              void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, list).then(() => {
                                if (allLiving) setNudge('Added to your tree. Living relatives stay private to your family. Tell us about someone who has passed away, a grandparent or great-grandparent, and we’ll search the records for them.');
                              });
                            }}
                          />
                        )}
                        {i === 0 && family.length > 0 && knownAsked && !photoAsked && (
                          <div className="g-in mt-2 rounded-lg bg-raised px-4 pt-4 pb-2 flex flex-col gap-3">
                            <p className="font-display font-semibold text-[18px] leading-[24px]">Do you have a photo of {family[0].name.split(/\s+/)[0]}?</p>
                            <p className="text-[16px] leading-[22px] text-muted -mt-1">Or an old letter or certificate. We’ll add it to the story.</p>
                            <button onClick={() => (dismissPhoto(), fileInput.current?.click())} className="h-14 rounded-lg border border-wine text-ink font-semibold text-[16px] hover:bg-cream">Upload a photo or file</button>
                            <button onClick={dismissPhoto} className="h-11 text-wine font-semibold text-[16px]">Not now</button>
                          </div>
                        )}
                      </>
                    )
                  ) : (a || live) && (
                    <div className="pt-2">
                      <div className="flex items-center justify-between gap-2 pb-2 mb-1">
                        <span className="font-mono text-[12px] uppercase tracking-[0.25em] text-wine">
                          Pastworthy
                          {a && (() => {
                            const c = parseAnswer(a.content).candidates;
                            return c?.some((x) => x.relation) ? <span className="ml-2 normal-case tracking-normal text-sm text-ivory bg-teal rounded-full px-2 py-0.5">+{c.length} new {c.length === 1 ? 'person' : 'people'} found</span> : null;
                          })()}
                        </span>
                        {a && <CopyButton text={`Q: ${q.content}\n\n${parseAnswer(a.content).text}`} />}
                      </div>
                      {live && !streaming && <SearchingPanel log={searchLog} people={researching} confirming={!!(q.pick || q.batch)} writing={q.content === '✨ Generate the stories'} />}
                      <Answer
                        text={a ? a.content : streaming}
                        interactive={!!a && (a === openList || (i === pairs.length - 1 && !parseAnswer(a.content).candidates?.length)) && !busy}
                        canAsk={!out}
                        onSend={(t) => void send(t)}
                        onPick={pickMatch}
                        onSubmit={submitReview}
                        tapState={a ? tapStateFor(messages.indexOf(a)) : undefined}
                        onDecide={a ? decideFor(messages.indexOf(a)) : undefined}
                        fromArchive={!!a?.archive}
                        hasFamily={family.length > 0}
                        onWeb={() => void send(q.content, undefined, undefined, undefined, true)}
                      />

                    </div>
                  )}
                </article>
              );
            })}
            {uploading.length > 0 && <UploadingPanel items={uploading} />}
            {!busy && messages.length > 0 && messages[messages.length - 1].role === 'user' && (messages[messages.length - 1].batch || messages[messages.length - 1].pick) && (
              <div className="rounded-lg border border-gold/60 bg-white p-4 font-sans flex items-center gap-3">
                <span className="text-2xl" aria-hidden>⏸️</span>
                <span className="flex-1 text-sm text-gray-700">The last search didn&apos;t finish{messages[messages.length - 1].batch?.kept?.length ? ` (${messages[messages.length - 1].batch!.kept.map((p) => p.name).slice(0, 3).join(', ')})` : ''}.</span>
                <button
                  onClick={() => {
                    const last = messages[messages.length - 1];
                    setMessages((m) => m.slice(0, -1));
                    void send(undefined, undefined, undefined, undefined, false, false, undefined, last);
                  }}
                  className="px-4 py-2 rounded bg-plum text-ivory text-sm font-semibold"
                >
                  Search again
                </button>
              </div>
            )}
            {!busy && cutShort.length > 0 && (
              <div className="rounded-lg border border-line bg-raised p-4 g-in">
                <p className="font-display text-[18px] leading-snug text-ink">The search for {cutShort[0].name} didn’t finish.</p>
                <p className="mt-1 text-sm text-muted">It wasn’t counted. Run it again to look for their parents, spouse and children.</p>
                <button onClick={() => void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, undefined, cutShort[0])} className="mt-3 px-4 py-2.5 rounded bg-wine text-cream text-sm font-bold">Search again</button>
              </div>
            )}
            {family.length > 0 && !busy && cutShort.length === 0 && openPeople === 0 && !Object.keys(taps).length && !revealed && family.length < STORY_AT && !out && (
              <KeepGoingCard
                people={family.length}
                target={STORY_AT}
                left={quota?.remaining}
                next={nextToSearch}
                side={sideNext}
                note={autoNote}
                onSearch={(p) => void send(undefined, undefined, undefined, undefined, false, false, undefined, undefined, undefined, p)}
                onAdd={() => setFindOpen(true)}
                onStory={seeHistory}
              />
            )}
            {family.length > 0 && !busy && cutShort.length === 0 && openPeople === 0 && !Object.keys(taps).length && (revealed ? newSinceReveal : family.length >= STORY_AT || out) && (
              <GenerateStoriesCard generations={gens} from={span.from} to={span.to} more={canFindMore} onMore={() => setFindOpen(true)} people={family.length} stories={storyTotal} update={revealed} waiting={0} onGo={seeHistory} />
            )}
            {revealed && storyTotal > 0 && !busy && (
              <HistoryCard
                profiles={profiles}
                stories={storyTotal}
                purchases={quota?.purchases || []}
                onOpen={(kind, person) => (kind === 'video' ? void openVideo(person) : setHistory({ kind, person }))}
              />
            )}
            {ready && revealed && !readyDismissed && !busy && <ReadyCard count={family.length} back={back} onPreview={() => setPreview(true)} onLater={() => setReadyDismissed(true)} />}
            <div ref={bottom} />
            </div>
          </div>

          {/* Composer / paywall */}
          <div className={ws ? '-mx-4 px-4 pb-4 -mb-3 sm:-mb-6 bg-cream' : ''}>{composer(false)}</div>
        </main>
        )}
      </div>
      {gateOpen && needsAccount && !account && (
        <div className="fixed inset-0 z-[60] bg-ink/60 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Create your free account">
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto g-in rounded-t-2xl sm:rounded-2xl">
            <AccountCard
              mode={authMode === 'signin' ? 'signin' : 'signup'}
              gated
              headline={gateWhy === 'second' ? 'Create a free account to start another family' : gateWhy === 'buy' ? (BETA_FREE ? 'Create a free account to unlock it' : 'Create a free account to buy') : undefined}
              sub={gateWhy === 'second' ? `You already started ${convs[0]?.title ? `“${convs[0].title.slice(0, 40)}”` : 'a family'} here. Continue it without signing up, or make a free account to start more.` : gateWhy === 'buy' ? 'So your purchase is saved and opens on any device.' : undefined}
              cancelLabel={gateWhy === 'second' && convs[0] ? 'Continue my family' : 'Not now'}
              onMode={setAuthMode}
              onCancel={() => {
                setGateOpen(false);
                setNeedsAccount(false);
                setErr('');
                if (gateWhy === 'second' && convs[0]) {
                  // Carry what they just typed into that family and search it there.
                  if (draft.trim()) setResend({ id: convs[0].id, text: draft.trim() });
                  openConversation(convs[0].id);
                }
              }}
              onDone={async (email) => {
                setAccount(email);
                setNeedsAccount(false);
                setGateOpen(false);
                setAuthMode(null);
                setErr('');
              }}
            />
          </div>
        </div>
      )}
      {builder && (() => {
        const stories = researching.filter((r) => /story/i.test(r.text || '') || r.state === 'queued');
        const doneW = researching.filter((r) => r.state === 'done' || r.state === 'error').length;
        const total = researching.length;
        const nowW = researching.filter((r) => r.state === 'searching').map((r) => r.name);
        const pct = total ? Math.max(4, Math.round((100 * doneW) / total)) : 6;
        const moreToSearch = nextAll.length + sideAll.length;
        const step = (state: 'done' | 'now' | 'next', title: string, sub?: string) => (
          <li className="flex gap-3 items-start">
            <span className={`mt-0.5 shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-[13px] font-bold ${state === 'done' ? 'bg-wine text-cream' : state === 'now' ? 'border-2 border-wine/25 border-t-wine animate-spin' : 'border border-line text-muted'}`}>{state === 'done' ? '✓' : ''}</span>
            <span className="min-w-0">
              <span className={`block text-[16px] leading-[22px] ${state === 'next' ? 'text-muted' : 'text-ink font-semibold'}`}>{title}</span>
              {sub && <span className="block text-[14px] leading-[19px] text-muted">{sub}</span>}
            </span>
          </li>
        );
        void stories;
        return (
          <div className="fixed inset-0 z-[55] bg-ink/75 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Your family’s history">
            <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-cream text-ink rounded-t-2xl sm:rounded-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {builder === 'check' ? (
                <>
                  {(() => {
                    const more = waitingCount > 0 || moreToSearch > 0;
                    const review = () => { setBuilder(null); window.scrollTo({ top: 0, behavior: 'smooth' }); };
                    const rowCls = 'w-full text-left rounded-lg px-4 py-3';
                    return (
                      <>
                        <p className="font-mono text-[12px] tracking-[0.2em] uppercase text-wine">Your family’s history</p>
                        <h2 className="font-display font-semibold text-[26px] leading-[32px] mt-1">{more ? 'Your search isn’t over yet' : 'Ready to build it?'}</h2>
                        <p className="mt-1 text-[15px] leading-[22px] text-muted">
                          {waitingCount > 0
                            ? `We discovered ${waitingCount} more ${waitingCount === 1 ? 'person' : 'people'} who ${waitingCount === 1 ? 'needs' : 'need'} your approval${moreToSearch ? `, and there are ${moreToSearch} people whose families we haven’t searched` : ''}.`
                            : moreToSearch > 0
                              ? `There are ${moreToSearch} people in your tree whose families we haven’t searched. Each search can discover more relatives.`
                              : 'Everyone in your tree has been searched.'}{' '}
                          The history is written from the people in your tree right now; you can add more afterwards and build it again.
                        </p>
                        <div className="mt-4 space-y-2">
                          <div className={`${rowCls} bg-raised flex items-baseline justify-between gap-3`}>
                            <span className="text-[15px] text-ink">In your tree, going into the history</span>
                            <span className="font-display font-semibold text-[24px] leading-none">{family.length}</span>
                          </div>
                          <button onClick={review} disabled={!waitingCount} className={`${rowCls} ${waitingCount ? 'bg-wine/10 border border-wine/40' : 'bg-raised'} disabled:cursor-default`}>
                            <span className="flex items-baseline justify-between gap-3">
                              <span className="text-[15px] text-ink font-semibold">Discovered, pending approval</span>
                              <span className="font-display font-semibold text-[24px] leading-none">{waitingCount}{waitingCount > 0 && <span className="ml-1 text-wine text-[20px]" aria-hidden>›</span>}</span>
                            </span>
                            {waitingCount > 0 && <span className="block mt-1 text-[13px] leading-[18px] text-muted">Tap to go through them. They are left out of the history until you approve them.</span>}
                          </button>
                          <button onClick={() => { setBuilder(null); setFindOpen(true); }} disabled={!moreToSearch} className={`${rowCls} ${moreToSearch ? 'bg-wine/10 border border-wine/40' : 'bg-raised'} disabled:cursor-default`}>
                            <span className="flex items-baseline justify-between gap-3">
                              <span className="text-[15px] text-ink font-semibold">People whose families we can still search</span>
                              <span className="font-display font-semibold text-[24px] leading-none">{moreToSearch}{moreToSearch > 0 && <span className="ml-1 text-wine text-[20px]" aria-hidden>›</span>}</span>
                            </span>
                            {moreToSearch > 0 && <span className="block mt-1 text-[13px] leading-[18px] text-muted">Tap to choose who. {quota ? `${quota.remaining} ${quota.remaining === 1 ? 'search' : 'searches'} left.` : ''}</span>}
                          </button>
                        </div>
                        {waitingCount > 0 ? (
                          <button onClick={review} className="mt-4 w-full h-14 rounded-lg bg-wine hover:bg-winehover text-cream font-semibold text-[16px]">Go through the {waitingCount} we discovered</button>
                        ) : searchNext.length > 0 ? (
                          <button onClick={() => searchMany(searchNext)} disabled={busy} className="mt-4 w-full min-h-14 px-3 py-2 rounded-lg bg-wine hover:bg-winehover text-cream font-semibold text-[16px] disabled:opacity-50">
                            Keep searching: {searchNext.length === moreToSearch ? `all ${searchNext.length}` : `the next ${searchNext.length}`} {searchNext.length === 1 ? 'person' : 'people'}
                            <span className="block text-[13px] font-normal text-cream/85">Uses {searchNext.length} {searchNext.length === 1 ? 'search' : 'searches'}. New relatives come up for your approval.</span>
                          </button>
                        ) : null}
                        <button onClick={buildHistory} className={`mt-2 w-full h-14 rounded-lg font-semibold text-[16px] ${more && (waitingCount > 0 || searchNext.length > 0) ? 'border border-ink text-ink' : 'bg-wine hover:bg-winehover text-cream'}`}>
                          {more ? `Build the history now with ${family.length} people` : `Build the history with these ${family.length} people`}
                        </button>
                      </>
                    );
                  })()}
                  <button onClick={() => setBuilder(null)} className="mt-1 w-full h-11 text-wine font-semibold text-[16px]">Not yet</button>
                </>
              ) : (
                <>
                  <p className="font-mono text-[12px] tracking-[0.2em] uppercase text-wine">Building your family’s history</p>
                  <h2 className="font-display font-semibold text-[26px] leading-[32px] mt-1">{total && doneW < total ? `Writing ${total} life stories` : 'Putting it together'}</h2>
                  <div className="mt-3 h-2 rounded-full bg-line overflow-hidden" aria-hidden>
                    <div className="h-full rounded-full bg-wine transition-[width] duration-700" style={{ width: `${pct}%` }} />
                  </div>
                  <ol className="mt-4 space-y-3">
                    {step('done', `${family.length} people confirmed`, 'The search for new people is paused while we build.')}
                    {step(total && doneW >= total ? 'done' : 'now', total ? `Life stories: ${doneW} of ${total} written` : 'Gathering what we found about each person', nowW.length ? `Writing ${nowW.slice(0, 3).join(', ')}${nowW.length > 3 ? ` and ${nowW.length - 3} more` : ''}` : undefined)}
                    {step(total && doneW >= total ? 'now' : 'next', 'Adding their pictures, maps and records')}
                    {step('next', 'Opening your family’s history')}
                  </ol>
                  <p className="mt-4 text-[14px] leading-[20px] text-muted">This can take a few minutes for a big family. Each story is written once and saved, so next time it opens straight away. It opens by itself when it’s ready, even if you hide this.</p>
                  <button onClick={() => setBuilder(null)} className="mt-3 w-full h-11 rounded-lg border border-line text-ink font-semibold text-[15px]">Hide and keep building</button>
                </>
              )}
            </div>
          </div>
        );
      })()}
      {filmsFor && (
        <div className="fixed inset-0 z-[57] bg-ink/80 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Choose your films" onClick={(e) => e.target === e.currentTarget && setFilmsFor(null)}>
          <div className="max-w-md mx-auto p-3 pt-10 pb-10">
            <div className="flex justify-end mb-2">
              <button onClick={() => setFilmsFor(null)} aria-label="Close" className="w-10 h-10 rounded-full bg-cream text-ink text-xl leading-none">×</button>
            </div>
            <Films family={filmsFor} me={{ name: accountLook.name, email: account || '' }} />
          </div>
        </div>
      )}
      {imported && (
        <div className="fixed inset-0 z-[58] bg-ink/85 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Your tree is rebuilt">
          <div className="w-full max-w-md bg-cream text-ink rounded-2xl p-5">
            <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-wine">From your own research</p>
            <h2 className="font-display font-semibold text-[26px] leading-[31px] mt-1">Your tree is rebuilt</h2>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[{ n: imported.people, t: 'people' }, { n: imported.generations, t: 'generations' }, { n: imported.withStories, t: 'with stories' }].map((x) => (
                <div key={x.t} className="rounded-lg bg-raised py-2.5">
                  <div className="font-display font-semibold text-[24px] leading-none">{x.n}</div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted mt-1">{x.t}</div>
                </div>
              ))}
            </div>
            <p className="text-[15px] leading-[22px] text-muted mt-3">
              Starting from {imported.root}. Nobody needed searching or confirming.
              {imported.cut ? ` Your file has ${imported.inFile.toLocaleString()} people; we took the ${imported.people} closest to ${imported.root}.` : ''}
              {imported.withStories === 0 ? ' Your file holds names and dates only, so the stories will come from the photos and documents you add, or from a search.' : ' We are turning your notes into stories now; they get better over the next minute or two.'}
              {imported.more ? ` We’re reading your other ${imported.more} ${imported.more === 1 ? 'file' : 'files'} now.` : ''}
            </p>
            <div className="mt-4 space-y-2">
              <button onClick={() => (setImported(null), void chooseFilms())} className="w-full h-12 rounded-lg bg-wine text-cream font-semibold">Choose your films</button>
              <button onClick={() => (setImported(null), seeHistory())} className="w-full h-12 rounded-lg bg-ink text-cream font-semibold">See the family’s history</button>
              <button onClick={() => setImported(null)} className="w-full h-11 rounded-lg border border-line font-semibold">Look at the tree</button>
            </div>
          </div>
        </div>
      )}
      {tellOpen && (
        <div className="fixed inset-0 z-[56] bg-ink/70 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Tell us what to change" onClick={(e) => { if (e.target === e.currentTarget) setTellOpen(false); }}>
          <div className="w-full max-w-md h-[86vh] sm:h-[38rem] flex flex-col bg-cream text-ink rounded-t-2xl sm:rounded-2xl">
            <div className="p-4 pb-3 flex items-start justify-between gap-3 border-b border-line">
              <div>
                <h2 className="font-display font-semibold text-[22px] leading-[28px]">Tell us what to do</h2>
                <p className="text-[14px] leading-[20px] text-muted">Change the tree, find pictures or search further, in your own words. We show what will happen before anything does.</p>
              </div>
              <button onClick={() => setTellOpen(false)} aria-label="Close" className="shrink-0 w-9 h-9 rounded-full border border-line text-lg leading-none">×</button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {!tellLog.length && (
                <div className="space-y-2">
                  <p className="text-[14px] text-muted">For example:</p>
                  {['Find great pictures of everyone and the places they lived', 'Find out more about my great-grandfather', 'Jean Berry and Jean O’Neill Berry are the same person', 'Stop searching the Zoppo family', 'Raul is the husband of Laura Woodhouse, not Laura Berry'].map((ex) => (
                    <button key={ex} onClick={() => setTellText(ex)} className="block w-full text-left px-3 py-2.5 rounded-lg border border-line bg-white text-[15px]">{ex}</button>
                  ))}
                </div>
              )}
              {tellLog.map((x, i) =>
                x.me ? (
                  <p key={i} className="ml-8 rounded-lg bg-raised px-3 py-2 text-[15px] leading-[21px]">{x.me}</p>
                ) : x.plan ? (
                  <div key={i} className="mr-4 rounded-lg border border-line bg-white px-3 py-3 text-[15px] leading-[21px]">
                    {x.plan.reply && <p>{x.plan.reply}</p>}
                    {x.plan.preview.map((pv) => (
                      <div key={pv.title} className="mt-2">
                        <p className="font-semibold">{pv.title}</p>
                        <p className="text-[13px] leading-[19px] text-muted">{pv.names.slice(0, 14).join(', ')}{pv.names.length > 14 ? ` and ${pv.names.length - 14} more` : ''}</p>
                      </div>
                    ))}
                    {x.plan.actions.length > 0 && (
                      <div className="mt-3 flex gap-2">
                        <button disabled={tellBusy} onClick={() => void tellDo(i, x.plan!)} className="flex-1 h-11 rounded-lg bg-wine text-cream font-semibold disabled:opacity-50">{tellBusy ? 'Working…' : 'Yes, do it'}</button>
                        <button disabled={tellBusy} onClick={() => setTellLog((l) => l.map((y, k) => (k === i ? { done: 'Left as it was.' } : y)))} className="h-11 px-4 rounded-lg border border-line font-semibold">No</button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p key={i} className="mr-4 rounded-lg border border-line bg-white px-3 py-2 text-[15px] leading-[21px]">{x.done}</p>
                ),
              )}
              {tellBusy && tellLog[tellLog.length - 1]?.me && <p className="mr-4 text-[14px] text-muted flex items-center gap-2"><span className="w-3.5 h-3.5 rounded-full border-2 border-line border-t-wine animate-spin" aria-hidden />Reading that against your tree…</p>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); void tellAsk(); }} className="p-3 border-t border-line flex gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <input value={tellText} onChange={(e) => setTellText(e.target.value)} maxLength={500} placeholder="What should we do?" aria-label="What should we do?" className="flex-1 min-w-0 h-12 rounded-lg border border-line bg-white px-3 text-[16px] focus:outline-none focus:border-wine" />
              <button disabled={tellBusy || tellText.trim().length < 3} className="h-12 px-4 rounded-lg bg-wine text-cream font-semibold disabled:opacity-50">Send</button>
            </form>
          </div>
        </div>
      )}
      {findOpen && (
        <div className="fixed inset-0 z-50 bg-ink/70 flex items-end sm:items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) setFindOpen(false); }}>
          <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto bg-cream text-ink rounded-t-xl sm:rounded-xl p-4 pb-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display font-semibold text-[22px] leading-[28px]">Find more relatives</h2>
                <p className="text-[14px] leading-[20px] text-muted">Pick where to search next. Each one uses one search{quota ? `; you have ${quota.remaining} left` : ''}.</p>
              </div>
              <button onClick={() => setFindOpen(false)} aria-label="Close" className="shrink-0 w-9 h-9 rounded-full border border-line text-lg leading-none">×</button>
            </div>
            {!out && searchNext.length > 1 && (
              <button onClick={() => searchMany(searchNext)} disabled={busy} className="mt-3 w-full min-h-12 px-3 py-2 rounded-lg bg-wine text-cream font-semibold disabled:opacity-50">
                Search {searchNext.length === nextAll.length + sideAll.length ? `all ${searchNext.length}` : `the next ${searchNext.length}`} at once
                <span className="block text-[13px] font-normal text-cream/85">Uses {searchNext.length} searches. Or pick one below.</span>
              </button>
            )}
            {out && (
              <button onClick={() => { setFindOpen(false); document.getElementById('gyh-limit')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} className="mt-3 w-full h-12 rounded-lg bg-wine text-cream font-semibold">You’re out of searches · Get more</button>
            )}
            {[
              { t: 'Go further back', d: 'People on your direct line whose parents aren’t in the tree yet.', list: nextAll, label: (p: Person) => `Find ${p.name}’s parents` },
              { t: 'Open a side branch', d: 'Husbands, wives, brothers and sisters. Their own families haven’t been searched.', list: sideAll, label: (p: Person) => `Search ${p.name}’s family` },
              { t: 'Try again', d: 'Searched twice already with nothing new found.', list: retryAll, label: (p: Person) => `Search ${p.name} again` },
            ].filter((g) => g.list.length > 0).map((g) => (
              <section key={g.t} className="mt-4">
                <h3 className="font-mono text-[11px] tracking-[0.2em] uppercase text-wine">{g.t}</h3>
                <p className="text-[13px] leading-[18px] text-muted mb-2">{g.d}</p>
                <div className="grid gap-1.5">
                  {g.list.slice(0, 12).map((p) => (
                    <button key={p.name + (p.years || '')} disabled={out || busy} onClick={() => searchPerson(p)} className="w-full px-3 py-2.5 rounded-lg border border-line bg-white text-left disabled:opacity-50">
                      <span className="block font-semibold text-[15px] leading-[20px]">{g.label(p)}</span>
                      <span className="block text-[13px] leading-[18px] text-muted truncate">{[p.relation, p.years].filter(Boolean).join(' · ')}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            <section className="mt-4">
              <h3 className="font-mono text-[11px] tracking-[0.2em] uppercase text-wine">Add someone you know</h3>
              <p className="text-[13px] leading-[18px] text-muted mb-2">Tap anyone in the tree to add their father, mother, son or daughter, or type a name in the box at the bottom of the page.</p>
              <button onClick={() => { setFindOpen(false); setTimeout(() => (box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), box.current?.focus()), 50); }} className="w-full h-11 rounded-lg border border-ink font-semibold text-[15px]">Type a name</button>
            </section>
          </div>
        </div>
      )}
      {editing && <EditSheet person={editing.person} isCard={!!editing.key} people={family.map((p) => p.name).filter((n) => n !== editing.person.name)} read={async (note) => { const r = await fetch('/api/interpret', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, person: { name: editing.person.name, relation: (editing.person as Person).relation }, note }) }).then((x) => (x.ok ? x.json() : null)).catch(() => null); return (r?.facts || {}) as Facts; }} onSave={(f) => void saveEdit(f)} onClose={() => setEditing(null)} />}
      {choose && (
        <ChooseSheet
          kind={choose}
          title={familyTitle}
          person={standoutName}
          purchases={quota?.purchases || []}
          onClose={() => setChoose(null)}
          onPick={async (id, item) => {
            setChoose(null);
            if (id === 'share') return void shareFamily();
            if (!owns(quota?.purchases, id, item) && !(await buyProduct(id, item))) return;
            if (id.startsWith('video')) void openVideo(item);
            else setHistory({ kind: 'doc', person: item });
          }}
        />
      )}
      {shareLink && (
        <ShareSheet
          url={shareLink.url}
          title={shareLink.title}
          living={shareLink.living || 0}
          includeLiving={!!shareLink.includeLiving}
          onLiving={async (on) => {
            setShareLink((s) => (s ? { ...s, includeLiving: on } : s));
            await fetch('/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, includeLiving: on }) }).catch(() => {});
          }}
          collabUrl={shareLink.collabUrl || null}
          owner={shareLink.owner !== false}
          collaborators={shareLink.collaborators || 0}
          onReset={async () => {
            const j = await fetch('/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, resetCollab: true }) }).then((r) => r.json()).catch(() => null);
            if (j?.collabUrl) setShareLink((s) => (s ? { ...s, collabUrl: j.collabUrl, collaborators: 0 } : s));
          }}
          onClose={() => setShareLink(null)}
        />
      )}
      {preview && <FamilyPreview people={family} back={back} onClose={() => setPreview(false)} />}
      {history?.kind === 'doc' && (
        <HistoryDoc
          convId={convId}
          profiles={history.person ? profiles.filter((p) => p.name === history.person) : profiles}
          people={family}
          written={written}
          person={history.person}
          owned={owns(quota?.purchases, history.person ? 'doc_person' : 'doc_full', history.person)}
          onBuy={() => void buyProduct(history.person ? 'doc_person' : 'doc_full', history.person)}
          onClose={() => setHistory(null)}
          onVideo={() => void openVideo(history.person)}
          onShare={() => void shareFamily()}
          onChoose={(kind) => setChoose(kind)}
          shareOwned={owns(quota?.purchases, 'share')}
        />
      )}
      {history?.kind === 'video' && (
        <VideoPreview
          convId={convId}
          person={history.person}
          me={{ name: accountLook.name, email: account || '' }}
          profiles={history.person ? profiles.filter((p) => p.name === history.person) : profiles}
          owned={owns(quota?.purchases, history.person ? 'video_person' : 'video_full', history.person)}
          price={price(history.person ? 'video_person' : 'video_full')}
          onBuy={() => void buyProduct(history.person ? 'video_person' : 'video_full', history.person)}
          onClose={() => setHistory(null)}
        />
      )}
    </div>
  );
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <div>
      <div className="font-display text-[24px] font-semibold text-cream leading-none">{big}</div>
      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-goldlight mt-1 leading-tight">{label}</div>
    </div>
  );
}

function ReadyCard({ count, back, onPreview, onLater }: { count: number; back: number; onPreview: () => void; onLater: () => void }) {
  return (
    <section className="mb-6 bg-gradient-to-br from-plum to-charcoal text-ivory rounded-lg border-2 border-gold p-5 text-center shadow-xl">
      <p className="font-display text-sm tracking-[0.25em] text-goldlight uppercase mb-2">✦ Your family story is ready ✦</p>
      <h2 className="font-display text-lg sm:text-2xl font-semibold mb-2 leading-snug">I have enough for an incredible document and video of your family.</h2>
      <p className="font-serif italic text-ivory/85 mb-4">
        {count} confirmed people{back ? `, reaching back ${back} generation${back === 1 ? '' : 's'} to your ${generationLabel(back).toLowerCase()}` : ''}. Would you like to preview everything I&apos;ve found?
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button onClick={onPreview} className="px-5 py-2.5 rounded bg-goldlight text-charcoal font-display text-sm font-bold uppercase tracking-wider hover:bg-white">Preview everything</button>
        <button onClick={onLater} className="px-4 py-2.5 rounded border border-goldlight/60 text-goldlight text-sm font-semibold hover:bg-white/10">Keep searching first</button>
      </div>
    </section>
  );
}

function genTitle(g: number) {
  if (g < 0) return generationLabel(-g);
  if (g === 0) return 'Starting generation';
  if (g === 1) return 'Children';
  if (g === 2) return 'Grandchildren';
  return `Generation +${g}`;
}

function FamilyPreview({ people, back, onClose }: { people: Person[]; back: number; onClose: () => void }) {
  const gens = [...new Set(people.map((p) => p.generation ?? 0))].sort((a, b) => a - b);
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center overflow-y-auto p-3 sm:p-8" onClick={onClose}>
      <div className="bg-parchment w-full max-w-3xl rounded-lg border-2 border-gold shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="bg-charcoal text-ivory rounded-t-lg px-5 py-4 flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-sm tracking-[0.25em] text-goldlight uppercase">Everything I&apos;ve found</p>
            <h2 className="font-display text-xl font-semibold">
              {people.length} people · {back} generation{back === 1 ? '' : 's'} back
            </h2>
          </div>
          <button onClick={onClose} className="text-goldlight text-2xl leading-none" aria-label="Close">×</button>
        </div>
        <div className="p-4 sm:p-6 space-y-6">
          {people.length === 0 && <p className="text-base text-gray-600">Confirm a person to start your tree.</p>}
          {gens.map((g) => (
            <div key={g}>
              <h3 className="font-display text-base uppercase tracking-[0.18em] text-plum font-bold border-b border-gold/40 pb-1 mb-2">
                {genTitle(g)} <span className="text-gray-500 normal-case tracking-normal font-normal">· {people.filter((p) => (p.generation ?? 0) === g).length}</span>
              </h3>
              <ul className="grid sm:grid-cols-2 gap-2">
                {people.filter((p) => (p.generation ?? 0) === g).map((p, i) => (
                  <li key={i} className="bg-white rounded border border-gold/30 p-3">
                    {p.relation && <div className="text-xs uppercase tracking-wider font-bold text-teal">{p.relation}</div>}
                    <div className="font-semibold text-charcoal">
                      {p.name}
                      {p.years && <span className="font-normal text-gray-600"> · {p.years}</span>}
                    </div>
                    {p.details && <p className="text-base text-gray-700 leading-snug mt-0.5">{p.details}</p>}
                    {p.source && <a href={p.source} target="_blank" rel="noopener noreferrer" className="text-sm text-teal underline">View record</a>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="px-5 pb-5 text-center space-y-2">
          <button disabled className="px-5 py-2.5 rounded bg-plum text-goldlight font-display text-sm font-bold uppercase tracking-wider border border-gold opacity-60 cursor-not-allowed">
            Create my family document &amp; video — coming next
          </button>
          <p className="text-sm text-gray-500">Keep confirming relatives to make it even richer.</p>
        </div>
      </div>
    </div>
  );
}

function QuestionCounter({ quota }: { quota: Quota }) {
  const freeLeft = Math.max(0, quota.free - quota.used);
  const label =
    quota.limit > quota.free
      ? `${quota.remaining} question${quota.remaining === 1 ? '' : 's'} left`
      : `${freeLeft} of ${quota.free} free questions left`;
  const pips = Math.min(quota.limit, 15);
  return (
    <div className="flex items-center gap-2" title={`${quota.used} asked · ${quota.remaining} remaining`}>
      <div className="hidden sm:flex gap-1">
        {Array.from({ length: pips }, (_, i) => (
          <span key={i} className={`w-2 h-2 rounded-full ${i < quota.used ? 'bg-white/20' : 'bg-goldlight'}`} />
        ))}
      </div>
      <span className={`px-2 sm:px-2.5 py-1 rounded border text-sm font-semibold ${quota.remaining > 0 ? 'border-gold bg-gold/20 text-goldlight' : 'border-crimson bg-crimson/30 text-ivory'}`}>
        <span className="hidden sm:inline">{label}</span>
        <span className="sm:hidden whitespace-nowrap">{quota.remaining} left</span>
      </span>
    </div>
  );
}

function Answer({
  text, interactive, canAsk, onSend: _onSend, onPick, onSubmit: _onSubmit, fromArchive, onWeb, hasFamily, tapState, onDecide,
}: {
  text: string; interactive: boolean; canAsk: boolean; onSend: (t: string) => void; onPick: (n: number) => void;
  onSubmit: (keep: number[], remove: number[]) => void; fromArchive?: boolean; onWeb?: () => void; hasFamily?: boolean;
  tapState?: (n: number, c: Candidate) => TapState; onDecide?: (ns: number[], action: 'keep' | 'remove') => void;
}) {
  const { text: prose, before, after, candidates, pending } = parseAnswer(text);
  // Once someone is confirmed, every list is a ✓ / ✕ list (accept or decline all at once).
  // Every list is a ✓ / ✕ list: accept everyone you recognize at once.
  const review = !!candidates?.length;
  void hasFamily;
  return (
    <div>
      <Md text={before.replace(/^Tip:.*$/m, '')} />
      {review && candidates && tapState && onDecide && <TapList candidates={candidates} stateOf={tapState} onDecide={onDecide} />}
      {candidates && candidates.length > 0 && !(tapState && onDecide) && (
        <div className="mt-4">
          <p className="text-sm font-display uppercase tracking-[0.18em] text-plum font-bold mb-2">
            {`${candidates.length} ${candidates.length === 1 ? 'person' : 'people'} found`}
          </p>
          <ol className="space-y-2">
            {candidates.map((c, i) => (
              <li key={i}>
                <CandidateCard n={i + 1} c={c} interactive={interactive} onPick={() => onPick(i + 1)} />
              </li>
            ))}
          </ol>
        </div>
      )}
      {after && (
        <div className="mt-4">
          <Md text={after.replace(/^Tip:.*$/m, '')} />
        </div>
      )}
      {pending === 'candidates' && (
        <p className="mt-4 text-sm font-mono text-teal flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-gold animate-pulse" /> Listing the people we found…
        </p>
      )}
      {(() => {
        const tip = prose.match(/^Tip:\s*(.*)$/m)?.[1];
        return tip && !fromArchive ? <p className="mt-3 text-base text-gray-600 italic">💡 {tip}</p> : null;
      })()}
      {fromArchive && interactive && onWeb && (
        <div className="mt-4 p-3 rounded-lg border border-dashed border-plum/40 bg-white/60 flex flex-wrap items-center justify-between gap-2">
          <span className="text-base text-gray-700">Not here? I can search the historical records instead.</span>
          <button disabled={!canAsk} onClick={onWeb} className="px-4 py-2 rounded bg-plum text-goldlight border border-gold font-display text-sm font-bold uppercase tracking-wider hover:bg-charcoal disabled:opacity-40">
            Search the records
          </button>
        </div>
      )}
    </div>
  );
}

type TapState = 'open' | 'adding' | 'added' | 'declining' | 'declined';

/**
 * People found: tap ✓ and they're added to the tree right away (and searched for their own
 * relatives in the background); tap ✕ and they're marked not family. Works on every list.
 */
/** Why we think a card is them, in plain words (the green line on the card). */
function matchReason(c: Candidate): { text: string; sure: boolean } {
  if (c.rejected) return { text: 'You said No before — found again', sure: false };
  if (c.confidence === 'verified') return { text: c.birth_place ? `Found in the records · ${c.birth_place}` : 'Found in the records', sure: true };
  if (c.confidence === 'likely') return { text: 'Name and dates match', sure: true };
  if (c.confidence === 'possible') return { text: 'Similar name — check the details', sure: false };
  return { text: c.years ? 'Name and dates match' : 'Years not found yet', sure: !!c.years };
}

/** "Is this them?" cards (Figma): photo, name, facts, family, the reason, Yes / No. Every card is the same
 *  height, so when one folds away the next card's Yes lands exactly where your thumb already is. */
function TapList({ candidates, stateOf, onDecide, hint = true, hide, onNone, onEdit, side, onOnly, onSearchToo }: { side?: boolean; onOnly?: () => void; onSearchToo?: () => void; onEdit?: (n: number, c: Candidate) => void; candidates: Candidate[]; stateOf: (n: number, c: Candidate) => TapState; onDecide: (ns: number[], action: 'keep' | 'remove') => void; hint?: boolean; hide?: Set<number>; onNone?: () => void }) {
  const states = candidates.map((c, i) => stateOf(i + 1, c));
  const open = states.filter((st) => st === 'open');
  const openNs = states.map((st, i) => (st === 'open' && !hide?.has(i + 1) ? i + 1 : 0)).filter(Boolean);
  // A photo used for more than one person can't be right for all of them: don't show it.
  const uses = new Map<string, number>();
  candidates.forEach((c) => c.image && uses.set(c.image, (uses.get(c.image) || 0) + 1));
  return (
    <div className={hint ? 'mt-4' : ''}>
      {hint && <p className="font-display text-[18px] leading-[28px] text-ink mb-3">Tap Yes on the ones you know. People can share a name, so check the details.</p>}
      <ol>
        {candidates.map((c, i) => {
          const n = i + 1;
          if (hide?.has(n)) return null;
          const st = states[i];
          const kept = st === 'adding' || st === 'added';
          const why = matchReason(c);
          const facts = [c.years, c.details].filter(Boolean).join(' · ');
          const face = c.image && uses.get(c.image) === 1 ? c.image : '';
          return (
            <div key={n} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${st === 'open' ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 delay-150'}`} aria-hidden={st !== 'open' || undefined}>
              <div className="min-h-0 overflow-hidden">
                <li data-open={st === 'open' ? '1' : undefined} className={`mb-3 p-4 rounded-lg border font-sans transition-colors scroll-mt-40 ${kept ? 'bg-raised border-wine' : 'bg-cream border-line'}`}>
                  <div className="flex gap-3 h-[118px]">
                    {face ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={face} alt="" referrerPolicy="no-referrer" onError={(e) => ((e.currentTarget.style.visibility = 'hidden'))} className="w-14 h-[72px] object-cover rounded-sm bg-line shrink-0" style={{ filter: 'sepia(.25)' }} />
                    ) : (
                      <span className="w-14 h-[72px] rounded-sm bg-line shrink-0 flex items-center justify-center font-display font-semibold text-[20px] text-ink/50" aria-hidden>
                        {c.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('')}
                      </span>
                    )}
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <span className="font-display font-semibold text-[18px] leading-[24px] text-ink line-clamp-1">{c.name}</span>
                      <span className="text-[16px] leading-[22px] text-ink line-clamp-2">{facts || 'Dates not found yet'}</span>
                      <span className="text-[16px] leading-[22px] text-wine font-semibold line-clamp-1">{c.relation || ' '}</span>
                      <span className={`flex items-center gap-1 text-[13px] leading-[18px] font-semibold ${why.sure ? 'text-[#2F6B4F]' : 'text-muted'}`}>
                        {why.sure && (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M5 12l5 5 9-10" />
                          </svg>
                        )}
                        <span className="truncate">{why.text}</span>
                      </span>
                    </div>
                  </div>
                  {side && (
                    <p className="pt-3 text-[14px] leading-[19px] text-ink">
                      <strong className="font-semibold">Not on your direct line.</strong> Adding them puts them in your tree and stops there: their own parents and family are not searched, and no search is used.
                    </p>
                  )}
                  <div className="flex gap-2 pt-3">
                    <button onClick={() => onDecide([n], 'keep')} disabled={st !== 'open'} aria-label={`Yes, ${c.name}`} className={`flex-1 h-11 rounded-lg border border-wine flex items-center justify-center gap-1 font-semibold text-[16px] transition-colors ${kept ? 'bg-wine text-cream' : 'text-wine [@media(hover:hover)]:hover:bg-wine [@media(hover:hover)]:hover:text-cream'}`}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M5 12l5 5 9-10" />
                      </svg>
                      {side ? 'Add, no search' : 'Yes'}
                    </button>
                    <button onClick={() => onDecide([n], 'remove')} disabled={st !== 'open'} aria-label={`No, not ${c.name}`} className="flex-1 h-11 rounded-lg border border-lilac text-ink flex items-center justify-center gap-1 font-semibold text-[16px] [@media(hover:hover)]:hover:bg-raised">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                      No
                    </button>
                  </div>
                  {(onOnly || onEdit) && (
                    <div className="mt-1 flex items-center justify-between gap-3 min-h-10 text-[14px] leading-[18px] font-semibold text-wine">
                      {side
                        ? onSearchToo && <button onClick={onSearchToo} disabled={st !== 'open'} className="py-2 text-left">Search their family too (1 search)</button>
                        : onOnly && <button onClick={onOnly} disabled={st !== 'open'} className="py-2 text-left">Add, but don’t search further</button>}
                      {onEdit && <button onClick={() => onEdit(n, c)} disabled={st !== 'open'} className="py-2 text-right ml-auto">Edit a detail</button>}
                    </div>
                  )}
                </li>
              </div>
            </div>
          );
        })}
      </ol>
      {onNone && open.length > 1 && (
        <button onClick={() => (onDecide(openNs, 'remove'), onNone())} className="w-full h-11 text-wine font-semibold text-[16px]">
          None of these
        </button>
      )}
    </div>
  );
}

/** A picture from the records: thumbnail with caption; hides itself if the link is broken. */
function Pic({ src, caption, className = '' }: { src: string; caption?: string; className?: string }) {
  const [bad, setBad] = useState(false);
  if (bad || !/^https:\/\//.test(src)) return null;
  return (
    <span className={`inline-flex flex-col align-top w-36 sm:w-44 mr-2 mb-2 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={caption || ''} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className="w-full h-28 sm:h-32 object-cover rounded border border-gold/40 bg-ivory" />
      {caption && <span className="mt-0.5 text-xs font-sans text-gray-600 leading-snug line-clamp-2 not-italic">{caption}</span>}
    </span>
  );
}

function Md({ text }: { text: string }) {
  if (!text.trim()) return null;
  // Everything after a "Sources" heading goes in a collapsed list.
  const cut = text.search(/^#{2,4}\s*Sources?\s*:?\s*$/im);
  const main = cut >= 0 ? text.slice(0, cut) : text;
  const sources = cut >= 0 ? text.slice(cut).replace(/^.*\n?/, '') : '';
  return (
    <div className="answer font-serif text-lg leading-relaxed text-gray-900">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" />, img: ({ node: _n, src, alt }) => <Pic src={String(src || '')} caption={alt} /> }}>
        {main}
      </ReactMarkdown>
      {sources.trim() && <Sources md={sources} />}
    </div>
  );
}

/** "Sources ▸" — collapsed until tapped; links show the site and a short path, not the full URL. */
function Sources({ md }: { md: string }) {
  const [open, setOpen] = useState(false);
  const count = (md.match(/^\s*[-*\d]+[.)]?\s+/gm) || []).length;
  const short = (href: string) => {
    try {
      const u = new URL(href);
      const path = decodeURIComponent(u.pathname).replace(/\/$/, '');
      return u.hostname.replace(/^www\./, '') + (path.length > 1 ? ` › ${path.length > 28 ? '…' + path.slice(-26) : path.slice(1)}` : '');
    } catch {
      return href;
    }
  };
  return (
    <div className="not-prose mt-4 border-t border-gold/30 pt-2 font-sans">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-2 text-sm font-semibold text-plum">
        <span className={`inline-block transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden>▸</span>
        Sources{count ? ` (${count})` : ''}
      </button>
      {open && (
        <div className="mt-1 text-sm leading-snug [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-1 break-words">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: ({ node: _n, href, children }) => {
                const label = typeof children === 'string' && /^https?:\/\//.test(children) ? short(children) : children;
                return <a href={href} target="_blank" rel="noopener noreferrer" className="text-teal underline">{label}</a>;
              },
            }}
          >
            {md}
          </ReactMarkdown>
        </div>
      )}
    </div>
  );
}

function Face({ src, name }: { src: string; name: string }) {
  const [bad, setBad] = useState(false);
  if (bad) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={name} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className="w-14 h-16 sm:w-16 sm:h-20 object-cover rounded border border-gold/50 shrink-0 bg-ivory" />;
}

function CandidateCard({ n, c, interactive, onPick }: { n: number; c: Candidate; interactive: boolean; onPick: () => void }) {
  const body = (
    <>
      {c.image && <Face src={c.image} name={c.name} />}
      <span className="min-w-0 flex-1">
        {c.relation && <span className="inline-block text-xs font-display uppercase tracking-wider font-bold text-teal bg-teal/10 rounded px-1.5 py-0.5 mb-1">{c.relation}</span>}
        {c.archive && <span className="inline-block text-xs uppercase tracking-wider font-bold rounded px-1.5 py-0.5 bg-plum text-goldlight mb-1 mr-1">In our archive · free</span>}
        <span className="block font-semibold text-charcoal">
          {c.name}
          {c.years && <span className="font-normal text-gray-600"> · {c.years}</span>}
        </span>
        {c.details && <span className="block text-base text-gray-700 line-clamp-2 leading-snug mt-0.5">{c.details}</span>}
        <StoryLine c={c} />
        {c.source && (
          <a href={c.source} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-block text-sm text-teal underline mt-1">
            View record
          </a>
        )}
      </span>
      {interactive && <span className="hidden sm:inline shrink-0 self-center text-plum font-display text-sm font-bold uppercase tracking-wider">{c.relation ? 'Confirm ✓' : 'This one →'}</span>}
    </>
  );
  const cls = 'w-full flex gap-3 items-start text-left p-3 rounded-lg border bg-white font-sans';
  return interactive ? (
    <div role="button" tabIndex={0} onClick={onPick} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick())} className={`${cls} border-gold/50 cursor-pointer hover:border-plum hover:shadow-md transition`}>
      {body}
    </div>
  ) : (
    <div className={`${cls} border-gold/20 opacity-80`}>{body}</div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="text-sm text-plum underline hover:text-gold"
    >
      {done ? 'Copied ✓' : 'Copy'}
    </button>
  );
}

function ModelPicker({ tiers, value, onChange, disabled }: { tiers: TierOpt[]; value: string; onChange: (t: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm" role="radiogroup" aria-label="Research model">
      {tiers.map((t) => {
        const on = t.tier === value;
        return (
          <button
            key={t.tier}
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(t.tier)}
            title={t.blurb}
            className={`px-2.5 py-1 rounded-full border transition ${on ? 'bg-plum text-ivory border-gold font-semibold' : 'bg-white text-charcoal border-gold/40 hover:bg-ivory'}`}
          >
            {t.label} <span className={on ? 'text-goldlight' : 'text-gray-500'}>· {t.name}</span>
          </button>
        );
      })}
    </div>
  );
}

function MetaLine({ meta }: { meta: AnswerMeta }) {
  const [open, setOpen] = useState(false);
  const cost = meta.cost < 0.01 ? `$${meta.cost.toFixed(4)}` : `$${meta.cost.toFixed(3)}`;
  return (
    <div className="mt-3 pt-2 border-t border-gold/20 text-sm font-sans text-gray-500">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-2 text-sm font-semibold text-plum">
        <span className={`inline-block transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden>▸</span>
        Model &amp; cost <span className="font-normal text-gray-500">· {cost}</span>
      </button>
      {open && (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
          <span><strong className="text-plum">{meta.modelName}</strong> ({meta.tier})</span>
          <span>Cost {cost}</span>
          <span>{meta.searches} {meta.tier.startsWith('gemini') ? 'Google' : 'web'} search{meta.searches === 1 ? '' : 'es'}</span>
          <span>{meta.seconds}s</span>
          <span>{meta.inputTokens.toLocaleString()} in / {meta.outputTokens.toLocaleString()} out tokens</span>
        </div>
      )}
      {meta.searchWidget && (
        // Google requires its Search suggestions to be shown with answers grounded in Google Search.
        <iframe
          title="Google Search suggestions"
          srcDoc={`<base target="_blank">${meta.searchWidget}`}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          className="w-full h-16 border-0 mt-1"
        />
      )}
    </div>
  );
}


// ---------------------------------------------------------------- searching UI

function SearchingPanel({ log, people, confirming, writing }: { log: string[]; people: Researching[]; confirming: boolean; writing?: boolean }) {
  const done = people.filter((p) => p.state === 'done' || p.state === 'error').length;
  return (
    <div className="gyh-in">
      <div className="relative overflow-hidden rounded-lg bg-charcoal text-ivory border border-gold/60 px-4 py-4">
        <div className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-goldlight/15 to-transparent gyh-sweep" />
        <div className="relative flex items-center gap-3">
          <span className="gyh-bob text-3xl" aria-hidden>{writing ? '✍️' : '🔍'}</span>
          <div>
            <p className="font-display text-lg font-semibold text-goldlight">
              {writing ? `Writing ${people.length || ''} life ${people.length === 1 ? 'story' : 'stories'}` : people.length ? `Researching ${people.length} ${people.length === 1 ? 'person' : 'relatives'} at once` : confirming ? 'Opening the records…' : 'Searching historical records…'}
            </p>
            <p className="text-base text-ivory/80">
              {writing ? `${done} of ${people.length} ready · saved stories are instant` : people.length ? `${done} of ${people.length} finished` : 'Census, birth, marriage and death records, obituaries, ship lists, newspapers'}
            </p>
          </div>
        </div>
        {people.length > 0 && (
          <div className="relative mt-3 h-2 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-goldlight transition-all duration-500" style={{ width: `${Math.max(6, (done / people.length) * 100)}%` }} />
          </div>
        )}
      </div>

      {people.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {people.map((p) => (
            <li key={p.key} className={`gyh-in rounded-lg border px-3 py-2.5 bg-white ${p.state === 'done' ? 'border-teal' : p.state === 'error' ? 'border-crimson/40' : 'border-gold/40'}`}>
              <div className="flex items-center gap-3">
                <span className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-base font-bold">
                  {p.state === 'done' ? <span className="w-8 h-8 rounded-full bg-teal text-white flex items-center justify-center">✓</span>
                    : p.state === 'error' ? <span className="text-crimson">!</span>
                    : <span className="w-6 h-6 rounded-full border-[3px] border-gold/30 border-t-plum animate-spin" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-charcoal text-lg leading-tight">
                    {p.name}
                    {p.years && <span className="font-normal text-gray-600 text-base"> · {p.years}</span>}
                  </span>
                  <span className="block text-base text-gray-600 truncate">
                    {p.state === 'queued' ? (/story/i.test(people.find((x) => x.text)?.text || '') ? 'Waiting to be written…' : 'Waiting their turn…') : p.text || 'Opening the records…'}
                  </span>
                </span>
                {p.state === 'done' && (p.found ?? 0) > 0 && <span className="shrink-0 text-sm font-bold text-teal bg-teal/10 rounded-full px-2 py-1">+{p.found}</span>}
              </div>
            </li>
          ))}
        </ul>
      ) : log.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {log.map((q, i) => (
            <li key={i} className="gyh-in flex items-center gap-2 text-base text-gray-700">
              {i === log.length - 1 ? <span className="w-4 h-4 rounded-full border-2 border-gold/30 border-t-plum animate-spin shrink-0" /> : <span className="text-teal shrink-0">✓</span>}
              <span className="truncate">{q}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- story grades

function Grade({ value }: { value: number }) {
  const label = value >= 9 ? 'Remarkable' : value >= 7 ? 'Great stories' : value >= 5 ? 'Good story' : value >= 3 ? 'Some details' : 'Records only';
  return (
    <span className="inline-flex items-center gap-1.5" title={`Story grade ${value}/10`}>
      <span className="inline-flex gap-0.5" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className={`w-2.5 h-2.5 rounded-full ${i < Math.round(value / 2) ? 'bg-gold' : 'bg-gold/20'}`} />
        ))}
      </span>
      <span className="text-sm font-semibold text-plum">{label}</span>
    </span>
  );
}

// While finding and confirming people, cards show who they are, not their stories: those are
// revealed together with "Generate the stories".
function StoryLine({ c: _c }: { c: Candidate }) {
  return null;
}

export function StoryLineFull({ c }: { c: Candidate }) {
  if (c.interest === undefined && !c.hook && !c.stories) return null;
  return (
    <span className="block mt-1.5">
      {c.interest !== undefined && <Grade value={c.interest} />}
      {!!c.stories && <span className="text-sm text-gray-600"> · {c.stories} {c.stories === 1 ? 'story' : 'stories'}</span>}
      {c.hook && <span className="block text-base italic text-plum leading-snug mt-0.5">“{c.hook}”</span>}
    </span>
  );
}

// ---------------------------------------------------------------- history preview

/**
 * While searching for more family: a placeholder person card for everyone being searched; the moment
 * one finishes, the relatives found appear right there as person cards (tappable once the round is saved).
 */
/** One line describing a search in progress, for the status bar. */
function searchSummary(list: Researching[], status = '') {
  if (!list.length) return status || 'Starting the search…';
  // Say who is being searched right now and what is happening, so it never looks stuck.
  const now = list.find((p) => p.state === 'searching' || p.state === 'archive');
  if (now && !/stor/i.test(now.text || '')) {
    const nth = list.length > 1 ? `${list.indexOf(now) + 1} of ${list.length} · ` : '';
    return `${nth}${now.name.split(/\s+/)[0]}: ${now.text || 'Searching the records…'}`;
  }
  const done = list.filter((p) => p.state === 'done' || p.state === 'error').length;
  const found = list.reduce((n, p) => n + (p.found || 0), 0);
  if (list.some((p) => /stor/i.test(p.text || ''))) return done === list.length ? 'Putting the history together…' : `Writing stories · ${done} of ${list.length} done`;
  if (done === list.length) return `Putting ${found} new relatives in order…`;
  return `Searched ${done} of ${list.length}${found ? ` · ${found} relatives found` : ''}`;
}

/** The search (Figma "The search"): a dark panel where the tree gains a leaf for every relative found,
 *  a headline, a progress bar with the time left, and each find or search in progress as it happens. */
function FeedLoader({ people, known }: { people: Researching[]; known: (c: Candidate) => boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const since = useRef(new Map<string, number>());
  const began = useRef(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  for (const p of people) if (p.state === 'searching' && !since.current.has(p.key)) since.current.set(p.key, Date.now());
  const shown = new Set<string>();
  const key = (c: Candidate) => `${c.name.toLowerCase().replace(/[^a-z]/g, '')}|${(c.years || '').match(/\d{4}/)?.[0] || ''}`;
  const found = people.flatMap((p) => (p.people || []).filter((c) => !known(c) && !shown.has(key(c)) && shown.add(key(c))).map((c) => ({ c, via: p.name })));
  const done = people.filter((p) => p.state === 'done' || p.state === 'error').length;
  const total = Math.max(1, people.length);
  const relatives = Math.max(found.length, people.reduce((n, p) => n + (p.found || 0), 0));
  const allDone = people.length > 0 && done === people.length;
  const first = (people[0]?.name || '').split(/\s+/)[0];
  const partial = people.reduce((n, p) => n + (p.state === 'done' || p.state === 'error' ? 1 : p.state === 'searching' ? Math.min(0.9, (now - (since.current.get(p.key) || now)) / 60000) : 0), 0);
  const pct = allDone ? 100 : Math.max(4, Math.round((100 * partial) / total));
  // Most searches take about a minute; say roughly how long is left.
  const elapsed = (now - began.current) / 1000;
  const left = Math.max(0, Math.round((elapsed / Math.max(0.05, pct / 100)) * (1 - pct / 100)));
  const timeLeft = allDone ? 'Almost ready' : pct < 8 ? 'This takes about a minute' : left > 50 ? 'About a minute left' : left > 8 ? `About ${Math.ceil(left / 5) * 5} seconds left` : 'Almost ready';
  const headline = allDone
    ? 'Writing it all down…'
    : relatives > 0
      ? `We found ${relatives} ${relatives === 1 ? 'relative' : 'relatives'}`
      : people.length > 1
        ? `Looking for ${people.length} people…`
        : `Looking for ${first || 'your family'}…`;
  const strip = (t = '') => t.replace(/\s·\s\d+s$/, '');
  return (
    <section className="mt-2 rounded-[20px] bg-ink text-cream border border-lilac/70 px-5 pt-6 pb-5 font-sans" aria-live="polite">
      <div className="flex flex-col items-center">
        <Tree width={150} empty={false} letter={(first[0] || '?').toUpperCase()} found={Math.min(10, relatives)} slow={0.4} />
        <h2 className="mt-3 font-display font-semibold text-[26px] leading-[32px] text-center">{headline}</h2>
        <div className="self-stretch mt-4 h-1.5 rounded-full bg-muted overflow-hidden" aria-hidden>
          <div className="h-full rounded-full bg-goldlight transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-[13px] leading-[18px] text-goldlight">{timeLeft}</p>
      </div>
      <ul className="mt-5 space-y-3">
        {people.map((p) =>
          p.state === 'done' || p.state === 'error' ? (
            <li key={p.key} className="g-in flex gap-3 p-4 rounded-lg bg-plum">
              <span className="w-6 h-6 rounded-full bg-cream flex items-center justify-center shrink-0">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A2340" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5 9-10" /></svg>
              </span>
              <span className="min-w-0">
                <span className="block text-[16px] leading-[22px] font-semibold">{p.name}</span>
                <span className="block font-mono text-[13px] leading-[18px] text-goldlight">{strip(p.text) || 'Searched'}</span>
              </span>
            </li>
          ) : (
            <li key={p.key} className="g-in flex gap-3 p-4 rounded-lg border border-lilac">
              <svg className="animate-spin shrink-0" width="24" height="24" viewBox="0 0 24 24" aria-hidden>
                <circle cx="12" cy="12" r="10" fill="none" stroke="#D1C4B2" strokeWidth="3" />
                <path d="M12 2a10 10 0 0 1 10 10" fill="none" stroke="#C4526B" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] leading-[22px] font-semibold">{p.name}</span>
                <span className="block font-mono text-[13px] leading-[18px] text-goldlight truncate">{p.state === 'queued' ? 'Waiting its turn' : strip(p.text) || 'Opening the records'}</span>
              </span>
            </li>
          ),
        )}
        {found.slice(-6).map(({ c, via }, i) => (
          <li key={`f${i}`} className="g-in flex gap-3 p-4 rounded-lg bg-plum">
            {c.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.image} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} className="w-8 h-10 object-cover rounded-sm shrink-0" />
            ) : (
              <span className="w-6 h-6 rounded-full bg-cream flex items-center justify-center shrink-0">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A2340" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5 9-10" /></svg>
              </span>
            )}
            <span className="min-w-0">
              <span className="block text-[16px] leading-[22px] font-semibold">{c.relation || c.name}</span>
              <span className="block font-mono text-[13px] leading-[18px] text-goldlight truncate">{[c.relation ? c.name : '', c.years].filter(Boolean).join(', ') || `Found in ${via}’s records`}</span>
            </span>
          </li>
        ))}
      </ul>
      {found.length > 0 && <p className="mt-4 text-[14px] text-goldlight text-center">You’ll say Yes or No to each one as soon as this round finishes.</p>}
    </section>
  );
}

/** At the free limit: the history is ready to see now, or unlock more people. */
function MilestoneCard({ people, found, stories, extra, free, waiting, busy, wanted, testMode, filmOwned, shareOwned, onShare, onClose, onRead, onWatch, onMore }: { people: number; found: number; stories: number; extra: boolean; free: number; waiting: number; busy: boolean; wanted: null | 'doc' | 'video'; testMode: boolean; filmOwned: boolean; shareOwned: boolean; onShare: () => void; onClose?: () => void; onRead: () => void; onWatch: () => void; onMore: (p: ProductId) => void }) {
  const btn = 'w-full h-14 rounded-lg font-semibold text-[16px] transition-colors disabled:opacity-70';
  return (
    <section className="g-in rounded-lg bg-raised p-5">
      <p className="font-mono text-[12px] tracking-[0.25em] uppercase text-wine">{extra ? 'Out of searches' : 'No free searches left'}</p>
      <h3 className="font-display font-semibold text-[24px] leading-[30px] mt-2">{extra ? 'You’ve used your extra searches' : `You’ve used your ${free} free searches`}</h3>
      <p className="font-display text-[18px] leading-[28px] mt-2">
        We’ve already found enough to surprise your family: <strong>{people} people</strong> in your tree{stories ? <> and <strong>{stories} stories</strong> from the records</> : ''}. What we found so far stays free to see.
      </p>
      <p className="text-[16px] leading-[22px] text-muted mt-2">
        We found {found} people so far{waiting ? `, ${waiting} still waiting to be searched` : ''} — and we believe we can find many more.
      </p>
      <div className="mt-4 space-y-2">
        <button onClick={() => onMore('people_100')} className={`${btn} bg-wine text-cream hover:bg-winehover`}>
          {PEOPLE_PACK} more searches · {price('people_100')}
        </button>
        <button onClick={() => onMore('people_20')} className={`${btn} border border-wine text-ink hover:bg-cream`}>
          {SMALL_PACK} more searches · {price('people_20')}
        </button>
        <button onClick={onRead} disabled={!!wanted} className="w-full h-11 text-wine font-semibold text-[16px] disabled:opacity-70">
          {wanted === 'doc' ? 'Preparing your story…' : 'See my story so far'}
        </button>
      </div>
      <div className="mt-2 pt-4 border-t border-line grid grid-cols-2 gap-2">
        <button onClick={onWatch} disabled={!!wanted} className="h-12 rounded-lg border border-lilac text-ink font-semibold text-[15px] hover:bg-cream disabled:opacity-70">
          {wanted === 'video' ? 'Preparing…' : filmOwned ? '▶ Watch the film' : `▶ The film · ${price('video_preview')}`}
        </button>
        <button onClick={onShare} className="h-12 rounded-lg border border-lilac text-ink font-semibold text-[15px] hover:bg-cream">
          Share{shareOwned ? '' : ` · ${price('share')}`}
        </button>
      </div>
      {busy && !wanted && <p className="text-[13px] text-muted mt-3">Finishing your last searches first — your story opens as soon as they’re done.</p>}
      {BETA_FREE ? (
        <p className="text-[14px] leading-[20px] text-ink mt-3"><strong className="font-semibold">Free during beta.</strong> No card and no charge: tap and it’s yours. All we ask is your <FeedbackLink className="underline text-wine font-semibold">feedback</FeedbackLink>.</p>
      ) : (
        testMode && <p className="text-[13px] text-muted mt-3">Demo: no charge yet — buying unlocks it right away.</p>
      )}
      {onClose && null}
    </section>
  );
}

function GenerateStoriesCard({ people, stories, update, waiting, onGo, more, onMore, generations = 0, from, to }: { people: number; stories: number; update: boolean; waiting: number; onGo: () => void; more?: boolean; onMore?: () => void; generations?: number; from?: number; to?: number }) {
  const years = from && to && to > from ? to - from : 0;
  const stats = [
    { n: people, t: people === 1 ? 'person' : 'people' },
    { n: generations, t: generations === 1 ? 'generation' : 'generations' },
    { n: years, t: 'years of history' },
    { n: stories, t: stories === 1 ? 'story found' : 'stories found' },
  ].filter((x) => x.n > 0);
  return (
    <section className="g-in rounded-lg bg-raised p-5">
      <p className="font-mono text-[12px] tracking-[0.25em] uppercase text-wine">{update ? 'New people in your tree' : more ? 'Found so far' : 'Everyone in your tree has been searched'}</p>
      <h3 className="font-display font-semibold text-[24px] leading-[30px] mt-2">{update ? 'Update your family’s history' : 'Your family’s history is ready'}</h3>
      <dl className="mt-4 grid grid-cols-2 gap-2">
        {stats.map((x) => (
          <div key={x.t} className="rounded-lg bg-cream px-3 py-3">
            <dd className="font-display font-semibold text-[28px] leading-none text-ink">{x.n}</dd>
            <dt className="mt-1 text-[14px] leading-[18px] text-muted">{x.t}</dt>
          </div>
        ))}
      </dl>
      <p className="text-[16px] leading-[22px] text-muted mt-3">
        {years ? `From ${from} to ${to === new Date().getFullYear() ? 'today' : to}. ` : ''}Every life, with their pictures, maps and records.
        {waiting ? ` ${waiting} ${waiting === 1 ? 'person is' : 'people are'} still waiting for your Yes or No above.` : ''}
      </p>
      <button onClick={onGo} className="mt-4 w-full h-14 rounded-lg bg-wine hover:bg-winehover text-cream font-semibold text-[16px]">
        {update ? 'Update the family’s history' : 'See the family’s history'}
      </button>
      {more && onMore && <button onClick={onMore} className="mt-2 w-full h-12 rounded-lg border border-ink text-ink font-semibold text-[16px]">Find more relatives</button>}
    </section>
  );
}

function HistoryCard({ profiles, stories, purchases, onOpen }: { profiles: Profile[]; stories: number; purchases: string[]; onOpen: (kind: 'doc' | 'video', person?: string) => void }) {
  const withStories = profiles.filter((p) => p.stories.length);
  const best = [...withStories].sort((a, b) => (b.interest ?? 0) - (a.interest ?? 0))[0];
  // People with an interesting story get their own document and video.
  const standouts = [...withStories].filter((p) => (p.interest ?? 0) >= 6 || p.stories.length >= 2).sort((a, b) => (b.interest ?? 0) - (a.interest ?? 0)).slice(0, 12);
  const tag = (id: ProductId, item?: string) => (owns(purchases, id, item) ? '' : ` · ${price(id)}`);
  return (
    <section className="gyh-in bg-ivory double-frame rounded-lg p-5 shadow-md">
      <p className="font-display text-sm tracking-[0.2em] text-gold uppercase font-bold mb-1">✦ Your family history</p>
      <h2 className="font-display text-xl font-semibold text-charcoal mb-1">
        {stories} {stories === 1 ? 'story' : 'stories'} about {withStories.length} {withStories.length === 1 ? 'person' : 'people'}
      </h2>
      {best && (
        <p className="font-serif text-lg text-gray-800 mb-3">
          <strong>{best.name}</strong>: {best.stories[0].title}
        </p>
      )}
      <div className="grid sm:grid-cols-2 gap-2">
        <button onClick={() => onOpen('doc')} className="px-4 py-3 rounded bg-plum text-goldlight border border-gold font-display text-sm font-bold uppercase tracking-wider hover:bg-charcoal text-left">
          📜 The full family history{tag('doc_full')}
          <span className="block normal-case tracking-normal font-sans font-normal text-ivory/80 text-xs mt-0.5">Every person, story, picture and map — a document to print and share</span>
        </button>
        <button onClick={() => onOpen('video')} className="px-4 py-3 rounded bg-charcoal text-goldlight border border-gold font-display text-sm font-bold uppercase tracking-wider hover:bg-plum text-left">
          🎬 The family film{tag('video_full')}
          <span className="block normal-case tracking-normal font-sans font-normal text-ivory/80 text-xs mt-0.5">Your whole family&apos;s history as one video · watch the start free</span>
        </button>
      </div>
      {standouts.length > 0 && (
        <div className="mt-4">
          <p className="font-display text-xs tracking-[0.2em] uppercase text-plum font-bold mb-2">Their own story · one person at a time</p>
          <ul className="space-y-2">
            {standouts.map((p) => (
              <li key={p.name} className="flex flex-wrap items-center gap-2 rounded border border-gold/40 bg-white px-3 py-2 font-sans">
                <span className="flex-1 min-w-[10rem]">
                  <span className="font-semibold text-charcoal">{p.name}</span>
                  <span className="block text-xs text-gray-600 line-clamp-1">{p.stories[0]?.title}</span>
                </span>
                <button onClick={() => onOpen('doc', p.name)} className="px-2.5 py-1 rounded-full border border-plum text-plum text-xs font-semibold hover:bg-plum/10">📖 Story doc{tag('doc_person', p.name)}</button>
                <button onClick={() => onOpen('video', p.name)} className="px-2.5 py-1 rounded-full border border-charcoal text-charcoal text-xs font-semibold hover:bg-charcoal/10">🎬 Their video{tag('video_person', p.name)}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function orderedProfiles(profiles: Profile[]) {
  return [...profiles].sort((a, b) => (a.generation ?? 0) - (b.generation ?? 0));
}

/** We aim for this many people before telling the story (or until the searches run out). */
const STORY_AT = 20;

/** Not at 20 yet and nobody waiting: say so, and offer the next searches instead of "story ready". */
function KeepGoingCard({ people, target, left, next, side = [], note, onSearch, onAdd, onStory }: { people: number; target: number; left?: number; next: Person[]; side?: Person[]; note?: string; onSearch: (p: Person) => void; onAdd: () => void; onStory: () => void }) {
  return (
    <section className="g-in rounded-lg bg-raised p-5">
      <p className="font-mono text-[12px] tracking-[0.25em] uppercase text-wine">{people} of {target} people</p>
      <h3 className="font-display font-semibold text-[24px] leading-[30px] mt-2">Keep going: {target - people} more to find</h3>
      {note && <p className="mt-2 text-[15px] leading-[21px] text-ink">{note.replace('searching for', 'we searched for')} Nothing new turned up there.</p>}
      <div className="mt-3 h-1.5 rounded-full bg-line overflow-hidden" aria-hidden>
        <div className="h-full rounded-full bg-wine" style={{ width: `${Math.round((100 * people) / target)}%` }} />
      </div>
      <p className="text-[16px] leading-[22px] text-muted mt-3">
        The story is best with {target} people{left != null ? `, and you have ${left} ${left === 1 ? 'search' : 'searches'} left` : ''}. {next.length ? 'Search further back from someone in your tree:' : side.length ? 'Your direct line has been searched. You can open a side branch, or add a name you know:' : 'Add a parent or grandparent you know and we search from there.'}
      </p>
      <div className="mt-3 grid gap-2">
        {next.map((p) => (
          <button key={p.name + (p.years || '')} onClick={() => onSearch(p)} className="w-full min-h-12 px-4 py-2.5 rounded-lg bg-wine hover:bg-winehover text-cream font-semibold text-[16px] text-left">
            Find {p.name}’s parents
          </button>
        ))}
        {!next.length && side.map((p) => (
          <button key={p.name + (p.years || '')} onClick={() => onSearch(p)} className="w-full min-h-12 px-4 py-2.5 rounded-lg bg-wine hover:bg-winehover text-cream font-semibold text-[16px] text-left">
            Search {p.name}’s family
            <span className="block text-[13px] font-normal text-cream/80">{p.relation || ''}</span>
          </button>
        ))}
        <button onClick={onAdd} className="w-full h-12 rounded-lg border border-ink text-ink font-semibold text-[16px]">More ways to find relatives</button>
      </div>
      <button onClick={onStory} className="mt-3 text-[15px] text-muted underline">See my story so far</button>
    </section>
  );
}

/** The live search, shown under the top bar: progress, how many are done, and who is being searched now. */
function SearchStatus({ people, status, waitingFor }: { people: Researching[]; status: string; waitingFor: string[] }) {
  const [now, setNow] = useState(() => Date.now());
  const began = useRef(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = Math.round((now - began.current) / 1000);
  const done = people.filter((p) => p.state === 'done' || p.state === 'error').length;
  const found = people.reduce((n, p) => n + (p.found || 0), 0);
  const active = people.filter((p) => p.state === 'searching' || p.state === 'archive');
  const queued = people.filter((p) => p.state === 'queued').length;
  const pct = people.length ? Math.max(5, Math.round((100 * (done + Math.min(0.9, secs / 70) * active.length)) / people.length)) : Math.min(90, 5 + secs);
  const strip = (t = '') => t.replace(/\s·\s\d+s$/, '');
  const names = waitingFor.slice(0, 2).join(' and ') + (waitingFor.length > 2 ? ` and ${waitingFor.length - 2} more` : '');
  const head = people.length
    ? done === people.length
      ? 'Putting everyone in order…'
      : `Searched ${done} of ${people.length}${found ? ` · ${found} ${found === 1 ? 'relative' : 'relatives'} found` : ''}`
    : names
      ? `Searching ${names}`
      : 'Searching the records';
  return (
    <div className="border-t border-lilac/50 px-3 py-2.5 text-ivory" aria-live="polite">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold truncate">{head}</span>
        <span className="shrink-0 font-mono text-[12px] text-goldlight">{secs}s</span>
      </div>
      <div className="mt-1.5 h-1 rounded-full bg-white/15 overflow-hidden" aria-hidden>
        <div className="h-full rounded-full bg-goldlight transition-[width] duration-700 ease-out" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      {active.slice(0, 3).map((p) => (
        <p key={p.key} className="mt-1.5 flex items-center gap-2 text-[13px] leading-[18px]">
          <span className="shrink-0 w-3 h-3 rounded-full border-2 border-goldlight/30 border-t-goldlight animate-spin" aria-hidden />
          <span className="shrink-0 font-semibold max-w-[45%] truncate">{p.name}</span>
          <span className="truncate text-ivory/70">{strip(p.text) || 'Opening the records'}</span>
        </p>
      ))}
      {!people.length && <p className="mt-1.5 text-[13px] leading-[18px] text-ivory/70">{status || 'Opening the records…'}</p>}
      {(active.length > 3 || queued > 0) && <p className="mt-1 text-[12px] text-ivory/60">{active.length - Math.min(3, active.length) + queued} more waiting their turn</p>}
    </div>
  );
}

type ManualPerson = { name: string; born?: string; place?: string; rel: string; of: string; generation: number; living: boolean; nosearch?: boolean };

/** "The family you know": the visitor types in parents and grandparents. Living relatives are only added
 *  to this family's tree (private, never searched); the search starts with those who have passed away. */
function KnownFamilyCard({ root, has, onAdd, onSkip }: { root: Person; has: (rel: string, of: string) => boolean; onAdd: (list: ManualPerson[]) => void; onSkip: () => void }) {
  type Row = { key: string; label: string; rel: 'father' | 'mother'; parent?: 'father' | 'mother'; name: string; born: string; passed: boolean };
  const first = root.name.split(/\s+/)[0];
  const [rows, setRows] = useState<Row[]>(() =>
    [
      { key: 'f', label: `${first}’s father`, rel: 'father' as const },
      { key: 'm', label: `${first}’s mother`, rel: 'mother' as const },
      { key: 'ff', label: 'Father’s father', rel: 'father' as const, parent: 'father' as const },
      { key: 'fm', label: 'Father’s mother', rel: 'mother' as const, parent: 'father' as const },
      { key: 'mf', label: 'Mother’s father', rel: 'father' as const, parent: 'mother' as const },
      { key: 'mm', label: 'Mother’s mother', rel: 'mother' as const, parent: 'mother' as const },
    ]
      .filter((r) => r.parent || !has(r.rel, root.name))
      .map((r) => ({ ...r, name: '', born: '', passed: !!r.parent })),
  );
  const [more, setMore] = useState(false);
  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const shown = rows.filter((r) => more || !r.parent);
  const filled = rows.filter((r) => r.name.trim().length >= 2);
  const submit = () => {
    const parentName = (which: 'father' | 'mother') => rows.find((r) => !r.parent && r.rel === which)?.name.trim() || '';
    onAdd(
      filled.map((r) => {
        const via = r.parent ? parentName(r.parent) : '';
        return r.parent && !via
          ? { name: r.name.trim(), born: r.born, rel: r.rel === 'father' ? 'grandfather' : 'grandmother', of: root.name, generation: (root.generation ?? 0) - 2, living: !r.passed }
          : { name: r.name.trim(), born: r.born, rel: r.rel, of: r.parent ? via : root.name, generation: (root.generation ?? 0) - (r.parent ? 2 : 1), living: !r.passed };
      }),
    );
  };
  const field = 'h-12 rounded-lg border border-line bg-cream px-3 text-[16px] text-ink placeholder:text-muted focus:outline-none focus:border-wine';
  return (
    <div className="g-in mt-2 rounded-lg bg-raised p-4">
      <p className="font-mono text-[12px] tracking-[0.25em] uppercase text-wine">The family you know</p>
      <p className="font-display font-semibold text-[20px] leading-[26px] mt-1.5">Who are {first}’s parents and grandparents?</p>
      <p className="text-[15px] leading-[21px] text-muted mt-1">Add the names you know. We search the records for relatives who have passed away. Living relatives are only added to your tree and stay private to your family.</p>
      <div className="mt-3 space-y-3">
        {shown.map((r) => (
          <div key={r.key}>
            <p className="text-[14px] font-semibold text-ink mb-1">{r.label}</p>
            <div className="flex gap-2">
              <input className={`${field} flex-1 min-w-0`} placeholder="Full name" value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} maxLength={80} aria-label={`${r.label}: full name`} />
              <input className={`${field} w-[92px]`} placeholder="Born" inputMode="numeric" value={r.born} onChange={(e) => set(r.key, { born: e.target.value.replace(/\D/g, '').slice(0, 4) })} aria-label={`${r.label}: year born`} />
            </div>
            <label className="mt-1.5 flex items-center gap-2 text-[14px] text-ink">
              <input type="checkbox" checked={r.passed} onChange={(e) => set(r.key, { passed: e.target.checked })} className="w-5 h-5 accent-[#8A2340]" />
              Has passed away
            </label>
          </div>
        ))}
      </div>
      {!more && (
        <button onClick={() => setMore(true)} className="mt-3 h-11 w-full rounded-lg border border-lilac text-ink font-semibold text-[15px]">
          + Add grandparents
        </button>
      )}
      <button onClick={submit} disabled={!filled.length} className="mt-3 h-14 w-full rounded-lg bg-wine text-cream font-semibold text-[16px] disabled:opacity-50">
        {filled.length ? `Add ${filled.length} to my tree` : 'Add to my tree'}
      </button>
      <button onClick={onSkip} className="h-11 w-full text-wine font-semibold text-[16px]">
        Not now
      </button>
    </div>
  );
}

/** Fix a detail: the family's word wins over the records. */
function EditSheet({ person, isCard, people = [], read, onSave, onClose }: { people?: string[]; read?: (note: string) => Promise<Facts>; person: { name: string; years?: string; details?: string; birth_place?: string; aka?: string[]; rel?: string; of?: string }; isCard: boolean; onSave: (f: Facts) => void; onClose: () => void }) {
  const ys = (person.years || '').match(/\d{4}/g) || [];
  const guess = (re: RegExp) => (person.details || '').match(re)?.[1]?.trim() || '';
  const [f, setF] = useState<Facts>({
    name: person.name,
    born: ys[0] || '',
    died: ys[1] || '',
    born_in: person.birth_place || guess(/\bborn (?:in|at) ([^;.]+)/i),
    lived_in: guess(/\b(?:lives|lived|living|grew up) in ([^;.]+)/i),
    note: '',
    aka: (person.aka || []).join(', '),
    rel: (person.rel || '').toLowerCase(),
    of: person.of || '',
    of_rel: '',
    of_of: '',
  });
  const OTHER = '__someone_else__';
  const [other, setOther] = useState(false); // related to someone who isn't in the tree yet
  const knownOf = !!f.of && people.includes(f.of);
  const sel = `${'mt-1 w-full h-12 rounded-lg border border-line bg-white px-2 text-[16px] text-ink focus:outline-none focus:border-wine'}`;
  const start = useRef(f);
  // Only what changed is sent, so untouched guesses aren't turned into family facts.
  const changed = () => {
    const c = Object.fromEntries(Object.entries(f).filter(([k, v]) => (v || '').trim() !== ((start.current as Record<string, string | undefined>)[k] || '').trim())) as Facts;
    // A relationship is always sent whole ("husband" of "Laura Garcia").
    if (c.rel || c.of || c.of_rel || c.of_of) return { ...c, rel: f.rel, of: (f.of || '').trim() };
    return c;
  };
  const dirty = Object.keys(changed()).length > 0;
  // "Someone else" needs their name and how they fit into the tree; a half-filled one is left out, never a reason to block saving.
  const otherOk = !other || (!!(f.of || '').trim() && !!f.of_rel && !!f.of_of);
  const [working, setWorking] = useState(false);
  const [understood, setUnderstood] = useState<Facts | null>(null);
  const save = async () => {
    let c = changed();
    if (other && !otherOk) {
      const { rel: _r, of: _o, of_rel: _a, of_of: _b, ...rest } = c;
      c = rest;
    }
    // A note in their own words is read for what it says about the tree ("X has a sister named Y, married to Z").
    if (c.note && read && !c.rel) {
      setWorking(true);
      const got = await read(c.note).catch(() => ({}) as Facts);
      setWorking(false);
      c = { ...got, ...c };
      if (got.rel && got.of) {
        // Show what was understood, and let them confirm it with one more tap.
        setF((x) => ({ ...x, ...got }));
        setOther(!people.includes(got.of));
        if (!understood) return setUnderstood(got);
      }
    }
    onSave(c);
  };
  const field = 'mt-1 w-full h-12 rounded-lg border border-line bg-white px-3 text-[16px] text-ink focus:outline-none focus:border-wine';
  const row = (k: keyof Facts, label: string, extra: Record<string, unknown> = {}) => (
    <label className="block text-[14px] font-semibold text-ink">
      {label}
      <input className={field} value={f[k] || ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} />
    </label>
  );
  return (
    <div className="fixed inset-0 z-[60] bg-ink/60 flex items-end sm:items-center justify-center" onClick={onClose} role="dialog" aria-modal="true" aria-label="Fix a detail">
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-cream rounded-t-2xl sm:rounded-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] g-in" onClick={(e) => e.stopPropagation()}>
        <p className="font-mono text-[13px] tracking-[0.06em] uppercase text-wine">You know best</p>
        <h3 className="font-display font-semibold text-[26px] leading-[32px] mt-1">Fix a detail</h3>
        <p className="text-[15px] leading-[21px] text-muted mt-1">Change anything that’s wrong. What you tell us wins over the records, and we’ll use it in the search.</p>
        <div className="mt-4 space-y-3">
          {row('name', 'Name', { maxLength: 80 })}
          <label className="block text-[14px] font-semibold text-ink">
            Also known as
            <input className={field} value={f.aka || ''} maxLength={200} placeholder="Other names for this same person" onChange={(e) => setF({ ...f, aka: e.target.value })} />
            <span className="block mt-1 text-[13px] font-normal text-muted">Separate names with commas. We search under all of them, show only the name above, and fold in anyone in your tree listed under them.</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {row('born', 'Born (year)', { inputMode: 'numeric', maxLength: 4 })}
            {row('died', 'Died (year)', { inputMode: 'numeric', maxLength: 4, placeholder: 'Still living' })}
          </div>
          {row('born_in', 'Born in', { maxLength: 80, placeholder: 'Town, state or country' })}
          {row('lived_in', 'Lives or lived in', { maxLength: 80 })}
          <fieldset className="rounded-lg border border-line p-3">
            <legend className="px-1 text-[14px] font-semibold text-ink">How are they related?</legend>
            <div className="grid grid-cols-[7.5rem_1fr] gap-2 items-end">
              <label className="block text-[13px] text-muted">
                They are the
                <select className={sel} value={f.rel || ''} onChange={(e) => setF({ ...f, rel: e.target.value })} aria-label="Relationship">
                  <option value="">choose…</option>
                  {RELS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
              <label className="block text-[13px] text-muted">
                of
                <select className={sel} value={other ? OTHER : knownOf ? f.of : ''} onChange={(e) => { const v = e.target.value; if (v === OTHER) (setOther(true), setF({ ...f, of: '' })); else (setOther(false), setF({ ...f, of: v, of_rel: '', of_of: '' })); }} aria-label="Related to">
                  {!knownOf && !other && <option value="">{f.of || 'choose…'}</option>}
                  {people.map((n) => <option key={n} value={n}>{n}</option>)}
                  <option value={OTHER}>Someone not in the tree yet…</option>
                </select>
              </label>
            </div>
            {other && (
              <div className="mt-3 space-y-2">
                <label className="block text-[13px] text-muted">
                  Their name
                  <input className={field} value={f.of || ''} maxLength={80} placeholder="Full name, for example Laura Garcia" onChange={(e) => setF({ ...f, of: e.target.value })} />
                </label>
                <div className="grid grid-cols-[7.5rem_1fr] gap-2 items-end">
                  <label className="block text-[13px] text-muted">
                    who is the
                    <select className={sel} value={f.of_rel || ''} onChange={(e) => setF({ ...f, of_rel: e.target.value })} aria-label="How that person is related">
                      <option value="">choose…</option>
                      {RELS.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </label>
                  <label className="block text-[13px] text-muted">
                    of
                    <select className={sel} value={f.of_of || ''} onChange={(e) => setF({ ...f, of_of: e.target.value })} aria-label="Of whom in the tree">
                      <option value="">choose…</option>
                      {people.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                </div>
                <p className="text-[13px] leading-[18px] text-muted">We add them to your tree as you describe them, without a search.</p>
              </div>
            )}
          </fieldset>
          <label className="block text-[14px] font-semibold text-ink">
            Or tell us in your own words
            <textarea className={`${field} h-auto py-2`} rows={3} maxLength={240} placeholder="For example: Evangelina has a sister named Laura Rocha Woodhouse, and she is married to Raul."  value={f.note || ''} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </label>
        </div>
        {other && !otherOk && <p className="mt-3 text-[14px] leading-[20px] text-muted">To link them to someone new, give that person’s name and how they fit into the tree. Or just describe it in the box above and we’ll work it out.</p>}
        {understood && (
          <p className="mt-3 rounded-lg bg-raised px-3 py-2.5 text-[15px] leading-[21px] text-ink" role="status">
            <strong className="font-semibold">Here’s what we understood:</strong> {f.name || person.name} is the {understood.rel} of {understood.of}
            {understood.of_rel && understood.of_of ? `, who is the ${understood.of_rel} of ${understood.of_of} and will be added to your tree` : ''}. Tap save again if that’s right, or change it above.
          </p>
        )}
        <button onClick={() => void save()} disabled={(!dirty && !isCard) || working} className="mt-4 w-full h-14 rounded-lg bg-wine text-cream font-semibold text-[16px] disabled:opacity-50 flex items-center justify-center gap-2">
          {working && <span className="w-4 h-4 rounded-full border-2 border-cream/40 border-t-cream animate-spin" aria-hidden />}
          {working ? 'Reading your note…' : understood ? 'Yes, save that' : isCard ? 'Save and say Yes' : 'Save'}
        </button>
        <button onClick={onClose} className="w-full h-11 text-wine font-semibold text-[16px]">
          Cancel
        </button>
      </div>
    </div>
  );
}

/** "Choose what to download" (Figma): films or documents, the whole family marked best value. */
function ChooseSheet({ kind, title, person, purchases, onClose, onPick }: { kind: 'film' | 'docs'; title: string; person?: string; purchases: string[]; onClose: () => void; onPick: (id: ProductId, item?: string) => void }) {
  type Opt = { id: ProductId; title: string; detail: string; item?: string; best?: boolean };
  const groups: { title: string; opts: Opt[] }[] =
    kind === 'film'
      ? [{ title: 'Family film', opts: [{ id: 'video_full', title: 'Whole family', detail: 'Includes every person', best: true }, ...(person ? [{ id: 'video_person' as ProductId, title: 'One person', detail: person, item: person }] : [])] }]
      : [
          {
            title: 'Family documents',
            opts: [
              { id: 'doc_full', title: 'Whole family', detail: 'Every branch, every person · PDF', best: true },
              ...(person ? [{ id: 'doc_person' as ProductId, title: 'One person', detail: person, item: person }] : []),
            ],
          },
          { title: 'Share with your family', opts: [{ id: 'share', title: 'Private link', detail: 'For WhatsApp, email or text' }] },
        ];
  const all = groups.flatMap((g) => g.opts);
  const [pick, setPick] = useState<Opt>(all[0]);
  const have = (o: Opt) => owns(purchases, o.id, o.item);
  return (
    <div className="fixed inset-0 z-[60] bg-ink/60 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Choose what to download">
      <div className="w-full max-w-md bg-cream rounded-t-2xl sm:rounded-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] g-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[13px] tracking-[0.06em] uppercase text-wine">{title}</p>
            <h3 className="font-display font-semibold text-[28px] leading-[34px] mt-1">Choose what to download</h3>
          </div>
          <button onClick={onClose} className="w-11 h-11 -mr-2 -mt-1 flex items-center justify-center" aria-label="Close">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#261D2D" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {groups.map((g) => (
          <div key={g.title} className="mt-5">
            <p className="font-display font-semibold text-[18px]">{g.title}</p>
            <div className="mt-2 space-y-2">
              {g.opts.map((o) => {
                const on = pick.id === o.id && pick.item === o.item;
                return (
                  <button key={o.id + (o.item || '')} onClick={() => setPick(o)} className={`w-full text-left flex items-center gap-3 p-4 rounded-lg border ${on ? 'border-wine bg-raised' : 'border-line bg-cream'}`}>
                    <span className={`w-5 h-5 rounded-full border-2 shrink-0 ${on ? 'border-wine bg-wine shadow-[inset_0_0_0_3px_#EFE6D6]' : 'border-lilac'}`} aria-hidden />
                    <span className="flex-1 min-w-0">
                      {o.best && <span className="block font-mono text-[11px] tracking-[0.2em] uppercase text-wine">Best value</span>}
                      <span className="block font-semibold text-[16px]">{o.title}</span>
                      <span className="block text-[14px] text-muted truncate">{o.detail}</span>
                    </span>
                    <span className="font-display font-semibold text-[18px]">{have(o) ? 'Yours' : price(o.id)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <button onClick={() => onPick(pick.id, pick.item)} className="mt-5 w-full h-14 rounded-lg bg-wine hover:bg-winehover text-cream font-semibold text-[16px]">
          {have(pick) ? (pick.id.startsWith('video') ? 'Watch it' : pick.id === 'share' ? 'Get the link' : 'Open it') : `Continue · ${price(pick.id)}`}
        </button>
      </div>
    </div>
  );
}

/** Share the family's private link: the phone's share menu, WhatsApp, an email draft, or copy. */
function ShareSheet({ url, title, living, includeLiving, onLiving, onClose, collabUrl, owner, collaborators, onReset }: { url: string; title: string; living: number; includeLiving: boolean; onLiving: (on: boolean) => void; onClose: () => void; collabUrl: string | null; owner: boolean; collaborators: number; onReset: () => Promise<void> }) {
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<null | 'view' | 'collab'>(null);
  const [resetting, setResetting] = useState(false);
  const collab = mode === 'collab';
  const link = collab && collabUrl ? collabUrl : url;
  const text = collab
    ? `I’m building our family tree — ${title} — and I’d like your help. With this link you can check the people I’ve found, say who’s right, fix details and add relatives:`
    : `I found our family's history — ${title}, back through the generations, with photos, maps and the stories of their lives. Take a look:`;
  const subject = collab ? `Help me with our family tree: ${title}` : `Our family history: ${title}`;
  const body = collab
    ? `Hi,\n\n${text}\n\n${link}\n\nThis link lets you make changes to the tree, so please don’t pass it on.\n`
    : `Hi,\n\n${text}\n\n${link}\n\nYou can also start your own family tree from there — the first 20 people are free.\n`;
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };
  const btn = 'flex items-center justify-center gap-2 w-full px-4 py-3.5 rounded-lg font-sans font-semibold text-base';
  const choice = 'w-full text-left rounded-xl border-2 p-4 flex gap-3 items-start';
  const Icon = ({ d }: { d: string }) => (
    <svg className="shrink-0 mt-0.5" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#8A2340" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
  );
  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-end sm:items-center justify-center p-3" onClick={onClose} role="dialog" aria-modal="true" aria-label="Invite your family">
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-cream text-ink rounded-2xl p-5 gyh-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-wine">Invite your family</p>
            <h3 className="font-display text-[24px] leading-[28px] font-semibold mt-1">{title}</h3>
          </div>
          <button onClick={onClose} className="shrink-0 w-9 h-9 rounded-full border border-line text-lg leading-none" aria-label="Close">×</button>
        </div>
        {!mode ? (
          <div className="mt-4 space-y-3">
            <p className="text-[15px] leading-[21px] text-muted">What should the person you invite be able to do?</p>
            <button onClick={() => setMode('view')} className={`${choice} border-line bg-white`}>
              <Icon d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
              <span>
                <span className="block font-semibold text-[17px] leading-[22px]">View only</span>
                <span className="block text-[14px] leading-[20px] text-muted mt-0.5">They can see the tree and read the stories. They can’t change anything.</span>
              </span>
            </button>
            <button onClick={() => owner && collabUrl && setMode('collab')} disabled={!owner || !collabUrl} className={`${choice} border-wine bg-white disabled:opacity-60`}>
              <Icon d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              <span>
                <span className="block font-semibold text-[17px] leading-[22px]">Collaborate</span>
                <span className="block text-[14px] leading-[20px] text-muted mt-0.5">
                  {owner ? 'They work on the tree with you: say Yes or No to people, fix details, add relatives and run searches.' : 'Only the person who started this tree can invite people to edit it.'}
                </span>
                {owner && collaborators > 0 && <span className="block text-[13px] text-wine font-semibold mt-1">{collaborators} {collaborators === 1 ? 'person is' : 'people are'} collaborating now</span>}
              </span>
            </button>
          </div>
        ) : (
          <>
            <div className="mt-4 rounded-lg bg-raised p-3 flex items-start justify-between gap-3">
              <p className="text-[14px] leading-[20px]">
                <strong>{collab ? 'Collaborate' : 'View only'}.</strong>{' '}
                {collab ? 'Anyone with this link can change your tree and use your searches. Send it only to relatives you trust.' : 'Anyone with this link can see the tree and read the history. They can’t change or download it.'}
              </p>
              <button onClick={() => setMode(null)} className="shrink-0 text-[14px] font-semibold text-wine underline">Change</button>
            </div>
            {!collab && living > 0 && (
              <label className="mt-3 flex items-start gap-2.5 rounded-lg bg-raised p-3 text-[14px] leading-[20px] text-ink">
                <input type="checkbox" checked={includeLiving} onChange={(e) => onLiving(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#8A2340]" />
                <span>
                  <strong>Include living relatives</strong> ({living}). Off, the shared page leaves them out to protect their privacy.
                </span>
              </label>
            )}
            {collab && living > 0 && <p className="mt-3 text-[13px] leading-[19px] text-muted">Collaborators see everyone in the tree, including the {living} living {living === 1 ? 'relative' : 'relatives'}.</p>}
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2.5">
              <span className="flex-1 truncate text-[14px]">{link.replace(/^https?:\/\//, '')}</span>
              <button onClick={copy} className="text-[14px] font-bold text-wine shrink-0">{copied ? 'Copied ✓' : 'Copy'}</button>
            </div>
            <div className="mt-3 space-y-2">
              {canShare && (
                <button onClick={() => navigator.share({ title: subject, text, url: link }).catch(() => {})} className={`${btn} bg-ink text-cream`}>
                  {collab ? 'Send the collaborate link…' : 'Send the view link…'}
                </button>
              )}
              <a href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`} target="_blank" rel="noopener noreferrer" className={`${btn} bg-[#25D366] text-white`}>
                WhatsApp
              </a>
              <a href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`} className={`${btn} border border-line bg-white`}>
                Email
              </a>
              {collab ? (
                <button
                  disabled={resetting}
                  onClick={async () => {
                    if (!window.confirm('Make a new collaborate link? The old link stops working and everyone who joined with it loses access.')) return;
                    setResetting(true);
                    await onReset();
                    setResetting(false);
                  }}
                  className="block w-full text-center text-[14px] text-wine underline pt-1"
                >
                  {resetting ? 'Making a new link…' : `Stop sharing and make a new link${collaborators ? ` (removes ${collaborators})` : ''}`}
                </button>
              ) : (
                <a href={url} target="_blank" rel="noopener noreferrer" className="block text-center text-[14px] text-wine underline pt-1">See what they&apos;ll see</a>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function HistoryDoc({ convId, profiles, people, written, person, owned, shareOwned, onBuy, onClose, onVideo, onShare, onChoose }: { convId: string | null; profiles: Profile[]; people: Person[]; written: Map<string, string>; person?: string; owned: boolean; shareOwned: boolean; onBuy: () => void; onClose: () => void; onVideo: () => void; onShare: () => void; onChoose: (kind: 'film' | 'docs') => void }) {
  const html = featureHtml({ profiles, people, written, person, owned, price: price(person ? 'doc_person' : 'doc_full') });
  const frame = useRef<HTMLIFrameElement>(null);
  // "Download the full history" inside the preview asks us to start the purchase.
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const t = e.data?.gyh;
      if (t === 'buy') onBuy();
      else if (t === 'film') onVideo();
      else if (t === 'choose') onChoose(e.data.kind === 'film' ? 'film' : 'docs');
      else if (t === 'save') window.location.href = '/account';
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [onBuy, onVideo, onChoose]);
  const name = person ? `${person.replace(/[^A-Za-z0-9 ]/g, '').trim()} - Life Story` : 'Family History';
  // The PDF is made on our server (photos baked in), so it looks like the page and works anywhere.
  const [making, setMaking] = useState(false);
  const pdf = async () => {
    if (making) return;
    setMaking(true);
    try {
      const r = await fetch(`/api/pdf?c=${encodeURIComponent(convId || '')}${person ? `&p=${encodeURIComponent(person)}` : ''}`);
      if (!r.ok) throw new Error(await r.text());
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await r.blob());
      a.download = `${name}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {
      alert(e instanceof Error && e.message ? e.message : 'The PDF could not be made right now.');
    } finally {
      setMaking(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="bg-ink text-cream px-3 h-14 flex items-center justify-between gap-2 border-b border-lilac/50">
        <button onClick={onClose} className="px-2 py-1 text-goldlight text-[15px] font-semibold" aria-label="Close">← Back</button>
        <span className="flex gap-2">
          {owned ? (
            <>
              <button onClick={() => void pdf()} disabled={making} className="px-3 py-1.5 rounded-lg bg-wine text-cream text-[14px] font-semibold disabled:opacity-70">{making ? 'Making PDF…' : '⬇ PDF'}</button>
            </>
          ) : (
            <button onClick={onBuy} className="px-3 py-1.5 rounded-lg bg-wine text-cream text-[14px] font-semibold">⬇ Download · {price(person ? 'doc_person' : 'doc_full')}</button>
          )}
          <button onClick={onShare} className="px-3 py-1.5 rounded-lg border border-lilac text-cream text-[14px] font-semibold">{shareOwned ? 'Share' : `Share · ${price('share')}`}</button>
          <button onClick={onVideo} className="px-3 py-1.5 rounded-lg border border-lilac text-cream text-[14px] font-semibold" aria-label="Video">▶</button>
        </span>
      </div>
      <iframe ref={frame} title={name} srcDoc={html} className="flex-1 w-full bg-cream" />
    </div>
  );
}

const FREE_SCENES = 4;

function VideoPreview({ profiles, onClose, convId, person, me }: { profiles: Profile[]; owned: boolean; price: string; onBuy: () => void; onClose: () => void; convId: string | null; person?: string; me: { name: string; email: string } }) {
  // The full film is made by our team: the family asks, we email the team their history and pictures, and they hear back.
  const [ask, setAsk] = useState<null | 'form' | 'sending' | 'done'>(null);
  const [who, setWho] = useState(me.name);
  const [mail, setMail] = useState(me.email);
  const [askErr, setAskErr] = useState('');
  const [asked, setAsked] = useState<null | { email: string }>(null);
  useEffect(() => {
    if (!convId) return;
    fetch(`/api/video-request?c=${convId}`).then((r) => r.json()).then((j) => j?.request && j.request.status !== 'failed' && setAsked({ email: j.request.email })).catch(() => {});
  }, [convId]);
  const request = async () => {
    setAskErr('');
    if (who.trim().length < 2) return setAskErr('Please tell us your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail.trim())) return setAskErr('Please give an email address we can reach you at.');
    setAsk('sending');
    const r = await fetch('/api/video-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: convId, name: who.trim(), email: mail.trim(), person }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) {
      setAsk('form');
      return setAskErr(j.error || 'We couldn’t send your request just now. Please try again.');
    }
    setAsked({ email: j.email || mail.trim() });
    setAsk('done');
  };
  const owned = true; // the preview plays through; the full film is requested, not unlocked
  const ps = orderedProfiles(profiles);
  const family = ps[0]?.name.split(' ').pop() || 'Your';
  const slides = [
    { kicker: 'A Pastworthy film', title: `The ${family} Family`, text: `${ps.length} ${ps.length === 1 ? 'life' : 'lives'} · ${ps.reduce((n, p) => n + p.stories.length, 0)} stories from the records` },
    ...ps.flatMap((p) => {
      const pics = (p.media || []).filter((x) => /^https:\/\//.test(x.url));
      const face = pics.find((x) => x.kind === 'portrait') || pics[0];
      const rest = pics.filter((x) => x !== face);
      return [
        { kicker: p.relation || 'Your family', title: `${p.name}${p.years ? ` · ${p.years}` : ''}`, text: p.summary || '', img: face?.url, cap: face?.caption },
        ...p.stories.slice(0, 3).map((s, k) => ({ kicker: p.name, title: s.title, text: s.text, img: rest[k]?.url || face?.url, cap: rest[k]?.caption })),
        ...rest.slice(3, 6).map((x) => ({ kicker: p.name, title: x.caption || '', text: '', img: x.url, cap: undefined as string | undefined })),
      ];
    }),
    { kicker: 'To be continued', title: 'Every story you confirm adds a new chapter', text: 'Ask us for the full film and our team will make it.' },
  ];
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const last = owned ? slides.length - 1 : Math.min(FREE_SCENES, slides.length) - 1;
    const t = setTimeout(() => (i < last ? setI(i + 1) : (setPlaying(false), setLocked(true))), 6500);
    return () => clearTimeout(t);
  }, [i, playing, slides.length]);
  const sl = slides[i] as (typeof slides)[number] & { img?: string; cap?: string };
  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col" onClick={() => !locked && !ask && setPlaying(!playing)}>
      {ask && (
        <div className="absolute inset-0 z-30 bg-ink/90 flex items-end sm:items-center justify-center p-3" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Get the full film">
          <div className="w-full max-w-md bg-cream text-ink rounded-2xl p-5">
            {ask === 'done' ? (
              <>
                <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-wine">Request received</p>
                <h3 className="font-display text-[24px] leading-[29px] font-semibold mt-1">Our team is working on your film</h3>
                <p className="text-[16px] leading-[23px] mt-2">A person on our team makes each film from your family’s history and pictures. We’ll be back to you within a few business hours, at <strong>{asked?.email}</strong>.</p>
                <button onClick={() => setAsk(null)} className="mt-4 w-full h-12 rounded-lg bg-wine text-cream font-semibold">OK</button>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-wine">The full film</p>
                    <h3 className="font-display text-[24px] leading-[29px] font-semibold mt-1">Ask us to make {person ? `${person.split(' ')[0]}’s` : 'your family’s'} film</h3>
                  </div>
                  <button onClick={() => setAsk(null)} aria-label="Close" className="shrink-0 w-9 h-9 rounded-full border border-line text-lg leading-none">×</button>
                </div>
                <p className="text-[15px] leading-[22px] text-muted mt-2">Our team makes it from your history and pictures, and gets back to you within a few business hours. Free while we’re in beta.</p>
                {asked && <p className="mt-3 rounded-lg bg-raised p-3 text-[14px] leading-[20px]">You’ve already asked for this film. We’ll write to <strong>{asked.email}</strong>. You can ask again if your tree has changed.</p>}
                <label className="block mt-3 text-[14px] font-semibold">Your name
                  <input value={who} onChange={(e) => setWho(e.target.value)} maxLength={80} autoComplete="name" className="mt-1 w-full h-12 rounded-lg border border-line bg-white px-3 text-[16px] font-normal focus:outline-none focus:border-wine" />
                </label>
                <label className="block mt-3 text-[14px] font-semibold">Email to reach you at
                  <input value={mail} onChange={(e) => setMail(e.target.value)} maxLength={200} type="email" inputMode="email" autoComplete="email" className="mt-1 w-full h-12 rounded-lg border border-line bg-white px-3 text-[16px] font-normal focus:outline-none focus:border-wine" />
                </label>
                {askErr && <p className="mt-2 text-[14px] text-wine font-semibold" role="alert">{askErr}</p>}
                <button disabled={ask === 'sending'} onClick={() => void request()} className="mt-4 w-full h-12 rounded-lg bg-wine text-cream font-semibold disabled:opacity-60">{ask === 'sending' ? 'Sending your request…' : 'Request my film'}</button>
              </>
            )}
          </div>
        </div>
      )}
      <div className="relative flex-1 overflow-hidden">
        {locked && (
          <div className="absolute inset-0 z-20 bg-black/80 flex flex-col items-center justify-center text-center p-6 gap-3" onClick={(e) => e.stopPropagation()}>
            <p className="font-display text-sm tracking-[0.25em] uppercase text-goldlight">That was the beginning</p>
            <h3 className="font-display text-2xl text-ivory font-semibold">Get the full film</h3>
            <p className="text-ivory/80 text-sm max-w-sm">Our team makes it from your family&apos;s history and pictures, and gets back to you within a few business hours.</p>
            <button onClick={() => setAsk('form')} className="px-6 py-3 rounded bg-goldlight text-charcoal font-display font-bold">{asked ? 'Requested ✓ · Ask again' : 'Request my film'}</button>
            <button onClick={onClose} className="text-goldlight underline text-sm">Not now</button>
          </div>
        )}
        <div key={`bg${i}`} className="absolute inset-0 kb-active" style={{ background: `radial-gradient(ellipse at ${30 + ((i * 23) % 40)}% ${30 + ((i * 17) % 40)}%, #4a3560 0%, #2B1E38 45%, #0d0a10 100%)` }} />
        {sl.img && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={`im${i}`} src={sl.img} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} className="absolute inset-0 w-full h-full object-cover kb-active opacity-60" />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-black/20" />
            {sl.cap && <p className="absolute bottom-2 right-3 text-xs text-ivory/70 italic max-w-[70%] text-right">{sl.cap}</p>}
          </>
        )}
        <div key={`tx${i}`} className="relative h-full flex flex-col items-center justify-center text-center px-6 gyh-in">
          <p className="font-display text-sm tracking-[0.3em] text-goldlight uppercase mb-3">{sl.kicker}</p>
          <h2 className="font-display text-3xl sm:text-5xl text-ivory font-semibold max-w-3xl leading-tight mb-5">{sl.title}</h2>
          {sl.text && <p className="font-serif italic text-xl sm:text-2xl text-ivory/85 max-w-2xl leading-relaxed">{sl.text}</p>}
        </div>
      </div>
      <div className="bg-black px-4 py-3 flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => setPlaying(!playing)} className="text-goldlight text-2xl w-10" aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
        <div className="flex-1 flex gap-1">
          {slides.map((_, k) => (
            <button key={k} onClick={() => setI(k)} className={`h-1.5 flex-1 rounded-full ${k <= i ? 'bg-goldlight' : 'bg-white/20'}`} aria-label={`Slide ${k + 1}`} />
          ))}
        </div>
        <button onClick={() => { setPlaying(false); setAsk('form'); }} className="shrink-0 px-3 py-2 rounded bg-goldlight text-charcoal text-sm font-bold whitespace-nowrap">{asked ? 'Requested ✓' : 'Get the full film'}</button>
        <button onClick={onClose} className="text-goldlight text-3xl leading-none w-10" aria-label="Close">×</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- uploads

const fileIcon = (kind: string) =>
  ({ photo: '📷', 'family tree': '🌳', 'family tree file': '🌳', certificate: '📜', census: '📋', 'ship manifest': '🚢', obituary: '📰', newspaper: '📰', letter: '✉️' } as Record<string, string>)[kind] || '📄';

/** Keeps the original, and for photos makes a 2000px web copy (for reading) and a 400px thumbnail. */
async function prepareUpload(f: File): Promise<{ original: Blob; type: string; sha256: string; web?: Blob; thumb?: Blob }> {
  const lower = f.name.toLowerCase();
  const type = f.type || (lower.endsWith('.pdf') ? 'application/pdf' : lower.endsWith('.ged') || lower.endsWith('.gedcom') ? 'text/plain' : 'application/octet-stream');
  const digest = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
  const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!type.startsWith('image/') || type === 'image/gif') {
    if (!/pdf|text|ged/.test(type + lower)) throw new Error(`${f.name}: please upload photos, PDFs or GEDCOM (.ged) files.`);
    return { original: f, type, sha256 };
  }
  const shrink = async (max: number, q: number) => {
    const bmp = await createImageBitmap(f);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
  };
  try {
    const [web, thumb] = await Promise.all([shrink(2000, 0.86), shrink(400, 0.8)]);
    return { original: f, type, sha256, web: web || undefined, thumb: thumb || undefined };
  } catch {
    return { original: f, type, sha256 }; // e.g. HEIC the browser can't draw: keep the original only
  }
}

function UploadingPanel({ items }: { items: UploadItem[] }) {
  const done = items.filter((i) => i.state !== 'reading').length;
  return (
    <section className="gyh-in rounded-lg bg-charcoal text-ivory border border-gold/60 p-4">
      <div className="flex items-center gap-3 mb-3">
        <span className="gyh-bob text-3xl" aria-hidden>📖</span>
        <div>
          <p className="font-display text-lg font-semibold text-goldlight">Reading your {items.length === 1 ? 'file' : `${items.length} files`}…</p>
          <p className="text-base text-ivory/80">Every name, date, place and relationship · {done} of {items.length} done</p>
        </div>
      </div>
      <ul className="space-y-2">
        {items.map((it, k) => (
          <li key={k} className="flex items-center gap-3 bg-white/5 rounded px-3 py-2">
            {it.state === 'reading' ? <span className="w-5 h-5 rounded-full border-[3px] border-white/20 border-t-goldlight animate-spin shrink-0" /> : it.state === 'done' ? <span className="text-teal-200 text-lg shrink-0">✓</span> : <span className="text-crimson text-lg shrink-0">!</span>}
            <span className="min-w-0">
              <span className="block truncate text-base font-semibold">{it.name}</span>
              {it.text && <span className={`block text-sm ${it.state === 'error' ? 'text-red-300' : 'text-ivory/70'}`}>{it.text}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}


// ---------------------------------------------------------------- accounts

function AccountCard({ mode, gated, onMode, onDone, onCancel, headline, sub, cancelLabel }: { mode: 'signup' | 'signin'; gated: boolean; headline?: string; sub?: string; cancelLabel?: string; onMode: (m: 'signup' | 'signin') => void; onDone: (email: string) => void; onCancel?: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ageOk, setAgeOk] = useState(false);
  // Forgot the password: a one-time code by email signs you in (and can set a new password).
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [code, setCode] = useState('');
  const [newPw, setNewPw] = useState('');
  const [note, setNote] = useState('');
  const [mail, setMail] = useState(false);
  useEffect(() => {
    fetch('/api/account').then((r) => r.json()).then((j) => setMail(!!j.mail)).catch(() => {});
  }, []);
  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    const r = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) setError(j.error || 'Something went wrong.');
    return r.ok ? j : null;
  };
  const sendCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError('Enter your email first, then tap “Email me a code”.');
    if (await post({ action: 'code', email })) {
      setStep('code');
      setCode('');
      setNote(`If ${email.trim()} has an account, a 6-digit code is on its way. It can take a minute; check spam too.`);
    }
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    const j = await post({ action: 'verify', email, code, newPassword: newPw || undefined });
    if (j) onDone(j.email);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const r = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: mode, email, password, ageOk }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(j.error || 'Something went wrong.');
    onDone(j.email);
  };
  if (step === 'code')
    return (
      <form onSubmit={verify} className="gyh-in bg-charcoal text-ivory rounded-lg border-2 border-gold p-5 shadow-xl space-y-3">
        <div className="text-center">
          <p className="font-display text-sm tracking-[0.22em] text-goldlight uppercase">Check your email</p>
          <h3 className="font-display text-xl font-semibold mt-1">Enter your 6-digit code</h3>
          <p className="text-base text-ivory/80 mt-1">{note}</p>
        </div>
        <label className="block">
          <span className="text-base text-ivory/85">Code</span>
          <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} className="mt-1 w-full rounded px-3 py-3 text-lg text-charcoal tracking-[0.4em] text-center font-mono" />
        </label>
        <label className="block">
          <span className="text-base text-ivory/85">New password <span className="text-ivory/60">(optional, 8+ characters)</span></span>
          <PasswordInput wrap="mt-1" minLength={8} autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} className="w-full rounded px-3 py-3 text-lg text-charcoal" />
        </label>
        {error && <p className="text-base text-red-300">{error}</p>}
        <button disabled={busy || code.length !== 6} className="w-full py-3.5 rounded bg-wine text-cream text-base font-bold disabled:opacity-50">
          {busy ? 'One moment…' : 'Sign in'}
        </button>
        <div className="flex justify-between text-base">
          <button type="button" disabled={busy} onClick={() => void sendCode()} className="text-goldlight underline">Send a new code</button>
          <button type="button" onClick={() => (setStep('form'), setError(''))} className="text-cream font-semibold underline">Back</button>
        </div>
      </form>
    );
  return (
    <form onSubmit={submit} className="gyh-in bg-charcoal text-ivory rounded-lg border-2 border-gold p-5 shadow-xl space-y-3">
      <div className="text-center">
        <p className="font-display text-sm tracking-[0.22em] text-goldlight uppercase">{mode === 'signup' ? '✦ Keep going — it’s free ✦' : 'Welcome back'}</p>
        <h3 className="font-display text-xl font-semibold mt-1">{mode === 'signup' ? headline || (gated ? 'Save your family and keep searching' : 'Create your free account') : 'Sign in to your family'}</h3>
        {mode === 'signup' && <p className="text-base text-ivory/80 mt-1">{sub || 'Just an email and a password. Everything you’ve found and uploaded is kept safe and opens on any device.'}</p>}
      </div>
      <label className="block">
        <span className="text-base text-ivory/85">Email</span>
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded px-3 py-3 text-lg text-charcoal" />
      </label>
      <label className="block">
        <span className="text-base text-ivory/85">Password {mode === 'signup' && <span className="text-ivory/60">(8+ characters)</span>}</span>
        <PasswordInput wrap="mt-1" required minLength={mode === 'signup' ? 8 : 1} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded px-3 py-3 text-lg text-charcoal" />
      </label>
      {mode === 'signup' && (
        <label className="flex items-start gap-2.5 text-[15px] leading-[21px] text-left">
          <input type="checkbox" required checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#8A2340]" />
          <span>I’m 18 or older, or I have a parent or guardian’s OK to use Pastworthy.</span>
        </label>
      )}
      {error && <p className="text-base text-red-300">{error}</p>}
      <button disabled={busy} className="w-full py-3.5 rounded bg-wine text-cream text-base font-bold disabled:opacity-50">
        {busy ? 'One moment…' : mode === 'signup' ? 'Create account & continue' : 'Sign in'}
      </button>
      {mode === 'signin' && mail && (
        <button type="button" disabled={busy} onClick={() => void sendCode()} className="block w-full text-center text-base text-goldlight underline">
          Forgot your password? Email me a code
        </button>
      )}
      <div className="flex justify-between text-base">
        <button type="button" onClick={() => onMode(mode === 'signup' ? 'signin' : 'signup')} className="text-goldlight underline">
          {mode === 'signup' ? 'I already have an account' : 'Create a new account'}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="text-cream font-semibold underline">{cancelLabel || 'Not now'}</button>}
      </div>
    </form>
  );
}
