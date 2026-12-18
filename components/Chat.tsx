'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { batchMessage, generationLabel, lastCandidates as findCandidates, parseAnswer, pickMessage, type Candidate } from '@/lib/blocks';
import remarkGfm from 'remark-gfm';
import { Logo } from './Chrome';
import type { AnswerMeta, ChatMessage, Conversation, Quota } from '@/lib/types';
import { FREE_QUESTIONS, PACK_PRICE, PACK_SIZE, type Person, READY_GENERATIONS, READY_PEOPLE, confirmedPeople } from '@/lib/types';

type ConvSummary = { id: string; title: string; updated_at: string };
type TierOpt = { tier: string; label: string; name: string; blurb: string };

const EXAMPLES = [
  'My father, Robert James Miller, born about 1948 in Dayton, Ohio, and my mother, Linda Kowalski, born 1950 in Toledo. His parents were Harold Miller and Ruth Becker.',
  'My grandmother Maria Lucia Esposito, born around 1921 in Sorrento, Italy, who emigrated to Brooklyn, NY, and her husband Giuseppe Moretti.',
  'Evangelina Woodhouse Ainsa, born 1929 in Mexico City, and her husband Horacio Rocha. Her parents were Harold Woodhouse and María de Jesús Ainsa of Sonora.',
];

export default function Chat() {
  const [quota, setQuota] = useState<Quota | null>(null);
  const [convs, setConvs] = useState<ConvSummary[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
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
  const box = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async (cid: string | null) => {
    const r = await fetch(`/api/chat${cid ? `?c=${encodeURIComponent(cid)}` : ''}`, { cache: 'no-store' });
    const j = await r.json();
    setQuota(j.quota);
    setConvs(j.conversations || []);
    setTestBypass(!!j.testBypass);
    setPaymentsLive(!!j.paymentsLive);
    setTiers(j.tiers || []);
    setModelPicker(!!j.modelPicker);
    setTier((cur) => cur || (typeof window !== 'undefined' && localStorage.getItem('gyh_tier')) || j.defaultTier || 'cheap');
    const c: Conversation | null = j.conversation;
    setConvId(c?.id || null);
    setMessages(c?.messages || []);
  }, []);

  // Initial load (+ returning from Stripe with ?session_id=)
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const cid = qs.get('c');
    const sid = qs.get('session_id');
    (async () => {
      if (sid) {
        const r = await fetch('/api/questions/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: sid }) });
        if (r.ok) setQuota((await r.json()).quota);
        window.history.replaceState(null, '', cid ? `/?c=${cid}` : '/');
      }
      await load(cid);
    })();
  }, [load]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streaming.length > 0, status]);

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
    if (!id) setTimeout(() => box.current?.focus(), 50);
  }

  // The match list in the latest answer, so typing "1" (or "#1") picks that person.
  const lastCandidates = findCandidates(messages);
  const family = confirmedPeople(messages);
  const back = Math.max(0, ...family.map((p) => -(p.generation ?? 0)));
  const reviewOpen = !!lastCandidates?.some((c) => c.relation);
  const found = family.length + (reviewOpen ? lastCandidates!.length : 0);
  const ready = family.length >= READY_PEOPLE || (back >= READY_GENERATIONS && family.length >= 6);
  const [preview, setPreview] = useState(false);
  const [readyDismissed, setReadyDismissed] = useState(false);

  /** Tapping (or typing the number of) a match confirms it. Free — never counts as a question. */
  function pickMatch(n: number) {
    const c = lastCandidates?.[n - 1];
    if (c) void send(undefined, n, c);
  }

  /** Submit a reviewed list of relatives in one go (free). keep/remove are 1-based card numbers. */
  function submitReview(keep: number[], remove: number[]) {
    if (!lastCandidates || !keep.length) return;
    void send(undefined, undefined, undefined, { keep, remove });
  }

  async function send(override?: string, pickN?: number, pickC?: Candidate, review?: { keep: number[]; remove: number[] }) {
    let text = (override ?? draft).trim();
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
    const isPick = !!(pickN && pickC) || !!review;
    if (!text || busy) return;
    if (!isPick && quota && quota.remaining <= 0) return;
    setErr('');
    setBusy(true);
    setStatus('Opening the archives…');
    setStreaming('');
    setDraft('');
    setMessages((m) => [
      ...m,
      {
        role: 'user',
        content: text,
        at: new Date().toISOString(),
        ...(review && lastCandidates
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
    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          review ? { keep: review.keep, remove: review.remove, conversationId: convId, tier } : pickN ? { pick: pickN, conversationId: convId, tier } : { message: text, conversationId: convId, tier },
        ),
      });
      if (!r.ok || !r.body) {
        const j = await r.json().catch(() => ({}));
        if (j.quota) setQuota(j.quota);
        throw new Error(j.error === 'no_questions_left' ? 'You have used all your questions.' : j.error || 'Something went wrong.');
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
          if (ev.type === 'start') {
            setQuota(ev.quota);
            if (!convId) {
              setConvId(ev.conversationId);
              window.history.replaceState(null, '', `/?c=${ev.conversationId}`);
            }
          } else if (ev.type === 'status') setStatus(ev.text);
          else if (ev.type === 'delta') {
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
      } else {
        setMessages((m) => [...m, { role: 'assistant', content: answer, at: new Date().toISOString(), meta }]);
        void fetch('/api/chat', { cache: 'no-store' }).then((r) => r.json()).then((j) => setConvs(j.conversations || []));
      }
    } catch (e: any) {
      setMessages((m) => m.slice(0, -1));
      if (!isPick) setDraft(text);
      setErr(e?.message || 'Something went wrong.');
    } finally {
      setBusy(false);
      setStatus('');
      setStreaming('');
    }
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
  const pairs: { q: ChatMessage; a?: ChatMessage; n: number }[] = [];
  let typed = 0;
  messages.forEach((m) => {
    if (m.role === 'user') pairs.push({ q: m, n: m.pick || m.batch ? 0 : ++typed });
    else if (pairs.length) pairs[pairs.length - 1].a = m;
  });
  const out = quota ? quota.remaining <= 0 : false;
  const empty = messages.length === 0;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-charcoal text-ivory border-b border-gold/40 shadow-lg">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebar(!sidebar)} className="lg:hidden text-goldlight text-lg px-1" aria-label="Your families">☰</button>
            <button onClick={() => openConversation(null)} className="flex items-center gap-3" aria-label="New family">
              <Logo />
              <span className="hidden md:inline-block font-serif italic text-goldlight/90 text-sm pl-1">Guardians of memory across oceans &amp; borders</span>
            </button>
          </div>
          {quota && <QuestionCounter quota={quota} />}
        </div>
      </header>
      <div className="bg-plum text-ivory border-b border-gold/40">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between text-xs gap-2">
          <div className="flex items-center gap-2">
            <span className="text-goldlight">✦</span>
            <span>
              <strong>{FREE_QUESTIONS} free questions</strong> to explore your family history — then {PACK_SIZE} more for ${PACK_PRICE}
            </span>
          </div>
          <button onClick={() => openConversation(null)} className="underline text-ivory/80 hover:text-goldlight">＋ Start a new family</button>
        </div>
      </div>

      <div className="flex-1 max-w-6xl w-full mx-auto px-4 flex gap-6">
        {/* Sidebar: past families */}
        <aside className={`${sidebar ? 'fixed inset-0 z-30 bg-black/50 lg:static lg:bg-transparent' : 'hidden'} lg:block lg:w-60 shrink-0`} onClick={() => setSidebar(false)}>
          <div className="bg-parchment lg:bg-transparent w-64 lg:w-auto h-full lg:h-auto p-4 lg:px-0 lg:py-6 lg:sticky lg:top-28 space-y-2" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => openConversation(null)} className="w-full text-left px-3 py-2 rounded bg-plum text-ivory text-xs font-semibold border border-gold hover:bg-charcoal">
              ＋ New family
            </button>
            <div className="text-[11px] font-display uppercase tracking-wider text-plum font-bold pt-2">Your families</div>
            {convs.length === 0 && <p className="text-xs text-gray-500">Your conversations will appear here.</p>}
            {convs.map((c) => (
              <button
                key={c.id}
                onClick={() => openConversation(c.id)}
                className={`w-full text-left px-3 py-2 rounded text-xs border transition ${c.id === convId ? 'bg-white border-gold text-charcoal font-semibold' : 'bg-white/50 border-gold/20 text-gray-700 hover:bg-white'}`}
              >
                <span className="line-clamp-2">{c.title || 'Untitled family'}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Thread */}
        <main className="flex-1 min-w-0 max-w-3xl mx-auto w-full py-6 flex flex-col">
          {empty && (
            <section className="bg-charcoal text-ivory p-6 sm:p-8 rounded-lg border border-gold/60 text-center shadow-xl mb-6">
              <p className="font-display text-xs tracking-[0.25em] text-goldlight uppercase mb-2">Your Family Historian</p>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-wide mb-3">Tell us about a family member whose history you&apos;d like to see</h1>
              <p className="font-serif italic text-lg text-ivory/85 max-w-2xl mx-auto">
                We recommend starting with someone and their spouse — maybe your father or your mother — and their parents. Share their <strong className="not-italic text-goldlight">names</strong>, <strong className="not-italic text-goldlight">where they lived</strong>, and the <strong className="not-italic text-goldlight">years they were born</strong>.
              </p>
              <p className="text-sm text-ivory/70 mt-3">Even just a name works — we&apos;ll show you the people we find in the records, and you tap the right one.</p>
              <div className="mt-5 grid gap-2 text-left">
                <span className="text-xs text-goldlight/80 text-center">Or start from an example:</span>
                {EXAMPLES.map((ex) => (
                  <button key={ex} onClick={() => { setDraft(ex); box.current?.focus(); }} className="text-xs text-ivory/85 bg-white/5 border border-gold/30 rounded px-3 py-2 hover:bg-white/10 text-left">
                    “{ex}”
                  </button>
                ))}
              </div>
            </section>
          )}

          {family.length > 0 && (
            <section className="sticky top-[60px] z-20 mb-6 bg-charcoal text-ivory border border-gold/60 rounded-lg px-4 py-3 shadow-lg">
              <div className="grid grid-cols-3 gap-2 text-center">
                <Stat big={String(back)} label={back ? `generation${back === 1 ? '' : 's'} back · ${generationLabel(back)}` : 'generations back'} />
                <Stat big={String(found)} label="people found" />
                <Stat big={String(family.length)} label="confirmed" />
              </div>
              <button onClick={() => setPreview(true)} className="mt-2 w-full text-[11px] text-goldlight underline hover:text-white">
                See everyone I&apos;ve found →
              </button>
            </section>
          )}

          <div className="space-y-8 flex-1">
            {pairs.map(({ q, a, n }, i) => {
              const live = !a && i === pairs.length - 1 && busy;
              return (
                <article key={i} className="space-y-3">
                  {q.batch ? (
                    <div className="ml-auto max-w-[90%] sm:max-w-[80%] bg-teal text-ivory rounded-lg rounded-br-sm px-4 py-3 shadow">
                      <div className="text-[10px] font-display uppercase tracking-[0.2em] text-goldlight mb-1">✓ You confirmed {q.batch.kept.length} relative{q.batch.kept.length === 1 ? '' : 's'} · free</div>
                      <p className="text-sm">{q.batch.kept.map((k) => k.name).join(' · ')}</p>
                      {q.batch.removed.length > 0 && <p className="text-xs opacity-70 mt-1 line-through">{q.batch.removed.join(' · ')}</p>}
                    </div>
                  ) : q.pick ? (
                    <div className="ml-auto max-w-[90%] sm:max-w-[80%] bg-teal text-ivory rounded-lg rounded-br-sm px-4 py-3 shadow">
                      <div className="text-[10px] font-display uppercase tracking-[0.2em] text-goldlight mb-1">✓ You confirmed · free</div>
                      <p className="text-sm font-semibold">
                        {q.pick.name}
                        {q.pick.years && <span className="font-normal opacity-80"> · {q.pick.years}</span>}
                      </p>
                      {q.pick.relation && <p className="text-xs opacity-85">{q.pick.relation}</p>}
                    </div>
                  ) : (
                    <div className="ml-auto max-w-[90%] sm:max-w-[80%] bg-plum text-ivory rounded-lg rounded-br-sm px-4 py-3 shadow">
                      <div className="text-[10px] font-display uppercase tracking-[0.2em] text-goldlight mb-1">Your question {n}</div>
                      <p className="text-sm whitespace-pre-wrap">{q.content}</p>
                    </div>
                  )}
                  {(a || live) && (
                    <div className="bg-ivory double-frame rounded-lg p-5 sm:p-7 shadow-md">
                      <div className="flex items-center justify-between gap-2 border-b border-gold/30 pb-2 mb-3">
                        <span className="text-[10px] font-display uppercase tracking-[0.2em] text-gold font-bold">
                          The Historian&apos;s Answer
                          {a && (() => {
                            const c = parseAnswer(a.content).candidates;
                            return c?.some((x) => x.relation) ? <span className="ml-2 normal-case tracking-normal text-[11px] text-ivory bg-teal rounded-full px-2 py-0.5">+{c.length} new {c.length === 1 ? 'person' : 'people'} found</span> : null;
                          })()}
                        </span>
                        {a && <CopyButton text={`Q: ${q.content}\n\n${parseAnswer(a.content).text}`} />}
                      </div>
                      {live && status && (
                        <p className="text-xs font-mono text-teal flex items-center gap-2 mb-2">
                          <span className="inline-block w-2 h-2 rounded-full bg-gold animate-pulse" /> {status}
                        </p>
                      )}
                      <Answer
                        text={a ? a.content : streaming}
                        interactive={!!a && i === pairs.length - 1 && !busy}
                        canAsk={!out}
                        onSend={(t) => void send(t)}
                        onPick={pickMatch}
                        onSubmit={submitReview}
                      />
                      {a?.meta && <MetaLine meta={a.meta} />}
                      {live && !streaming && !status && <p className="text-xs text-gray-500">Thinking…</p>}
                    </div>
                  )}
                </article>
              );
            })}
            {ready && !readyDismissed && !busy && <ReadyCard count={family.length} back={back} onPreview={() => setPreview(true)} onLater={() => setReadyDismissed(true)} />}
            <div ref={bottom} />
          </div>

          {/* Composer / paywall */}
          <div className={`${out || reviewOpen || (ready && !readyDismissed) ? '' : 'sticky bottom-0'} pt-4 pb-4 bg-gradient-to-t from-parchment via-parchment to-transparent mt-6`}>
            {err && <p className="text-sm text-crimson mb-2 text-center">{err}</p>}
            {modelPicker && !out && tiers.length > 0 && (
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
            {out ? (
              <div className="bg-charcoal text-ivory rounded-lg border border-gold p-5 text-center space-y-3 shadow-xl">
                <p className="font-display text-xs tracking-[0.22em] text-goldlight uppercase">You&apos;ve used all {quota!.limit} of your questions</p>
                <h3 className="font-display text-xl font-semibold">Keep exploring your family&apos;s story</h3>
                <div className="flex flex-wrap justify-center gap-2">
                  <button onClick={buy} disabled={!paymentsLive} className="px-5 py-2.5 rounded bg-goldlight text-charcoal font-display text-xs font-bold uppercase tracking-wider hover:bg-white transition disabled:opacity-50">
                    Get {PACK_SIZE} more questions — ${PACK_PRICE}
                  </button>
                  {testBypass && (
                    <button onClick={bypass} className="px-4 py-2.5 rounded border border-dashed border-goldlight text-goldlight text-xs font-semibold hover:bg-white/10">
                      Tester bypass: add {PACK_SIZE} free questions
                    </button>
                  )}
                </div>
                {!paymentsLive && <p className="text-[11px] text-ivory/60">Checkout opens once payments are switched on.</p>}
                {lastCandidates && lastCandidates.length > 0 && <p className="text-[11px] text-ivory/70">You can still tap the matches above to confirm relatives — that&apos;s always free.</p>}
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-gold/50 shadow-lg focus-within:border-plum transition">
                <textarea
                  ref={box}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  rows={3}
                  placeholder={empty ? 'e.g. My father, Robert Miller, born about 1948 in Dayton, Ohio, and my mother, Linda Kowalski, born 1950 in Toledo…' : lastCandidates?.length ? `Tap a match above, type its number (1–${lastCandidates.length}), or add more details…` : 'Ask a follow-up question about this family…'}
                  className="w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] text-charcoal placeholder:text-gray-400 focus:outline-none"
                  disabled={busy}
                  aria-label="Your question"
                />
                <div className="flex items-center justify-between px-3 pb-2.5">
                  <span className="text-[11px] text-gray-500">
                    {quota ? `${quota.remaining} of ${quota.limit} question${quota.limit === 1 ? '' : 's'} left` : ''}
                    <span className="hidden sm:inline"> · Enter to send, Shift+Enter for a new line</span>
                  </span>
                  <button
                    onClick={() => void send()}
                    disabled={busy || !draft.trim()}
                    className="w-9 h-9 rounded-full bg-plum text-goldlight border border-gold flex items-center justify-center hover:bg-charcoal disabled:opacity-40 transition"
                    aria-label="Send"
                  >
                    {busy ? <span className="w-3 h-3 rounded-sm bg-goldlight animate-pulse" /> : <span className="text-lg leading-none">↑</span>}
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
      {preview && <FamilyPreview people={family} back={back} onClose={() => setPreview(false)} />}
    </div>
  );
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <div>
      <div className="font-display text-2xl font-bold text-goldlight leading-none">{big}</div>
      <div className="text-[10px] uppercase tracking-wider text-ivory/75 mt-1 leading-tight">{label}</div>
    </div>
  );
}

function ReadyCard({ count, back, onPreview, onLater }: { count: number; back: number; onPreview: () => void; onLater: () => void }) {
  return (
    <section className="mb-6 bg-gradient-to-br from-plum to-charcoal text-ivory rounded-lg border-2 border-gold p-5 text-center shadow-xl">
      <p className="font-display text-xs tracking-[0.25em] text-goldlight uppercase mb-2">✦ Your family story is ready ✦</p>
      <h2 className="font-display text-lg sm:text-2xl font-semibold mb-2 leading-snug">I have enough for an incredible document and video of your family.</h2>
      <p className="font-serif italic text-ivory/85 mb-4">
        {count} confirmed people{back ? `, reaching back ${back} generation${back === 1 ? '' : 's'} to your ${generationLabel(back).toLowerCase()}` : ''}. Would you like to preview everything I&apos;ve found?
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button onClick={onPreview} className="px-5 py-2.5 rounded bg-goldlight text-charcoal font-display text-xs font-bold uppercase tracking-wider hover:bg-white">Preview everything</button>
        <button onClick={onLater} className="px-4 py-2.5 rounded border border-goldlight/60 text-goldlight text-xs font-semibold hover:bg-white/10">Keep searching first</button>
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
            <p className="font-display text-xs tracking-[0.25em] text-goldlight uppercase">Everything I&apos;ve found</p>
            <h2 className="font-display text-xl font-semibold">
              {people.length} people · {back} generation{back === 1 ? '' : 's'} back
            </h2>
          </div>
          <button onClick={onClose} className="text-goldlight text-2xl leading-none" aria-label="Close">×</button>
        </div>
        <div className="p-4 sm:p-6 space-y-6">
          {people.length === 0 && <p className="text-sm text-gray-600">Confirm a person to start your tree.</p>}
          {gens.map((g) => (
            <div key={g}>
              <h3 className="font-display text-sm uppercase tracking-[0.18em] text-plum font-bold border-b border-gold/40 pb-1 mb-2">
                {genTitle(g)} <span className="text-gray-500 normal-case tracking-normal font-normal">· {people.filter((p) => (p.generation ?? 0) === g).length}</span>
              </h3>
              <ul className="grid sm:grid-cols-2 gap-2">
                {people.filter((p) => (p.generation ?? 0) === g).map((p, i) => (
                  <li key={i} className="bg-white rounded border border-gold/30 p-3">
                    {p.relation && <div className="text-[10px] uppercase tracking-wider font-bold text-teal">{p.relation}</div>}
                    <div className="font-semibold text-charcoal">
                      {p.name}
                      {p.years && <span className="font-normal text-gray-600"> · {p.years}</span>}
                    </div>
                    {p.details && <p className="text-sm text-gray-700 leading-snug mt-0.5">{p.details}</p>}
                    {p.source && <a href={p.source} target="_blank" rel="noopener noreferrer" className="text-[11px] text-teal underline">View record</a>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="px-5 pb-5 text-center space-y-2">
          <button disabled className="px-5 py-2.5 rounded bg-plum text-goldlight font-display text-xs font-bold uppercase tracking-wider border border-gold opacity-60 cursor-not-allowed">
            Create my family document &amp; video — coming next
          </button>
          <p className="text-[11px] text-gray-500">Keep confirming relatives to make it even richer.</p>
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
      <span className={`px-2.5 py-1 rounded border text-xs font-semibold ${quota.remaining > 0 ? 'border-gold bg-gold/20 text-goldlight' : 'border-crimson bg-crimson/30 text-ivory'}`}>{label}</span>
    </div>
  );
}

function Answer({
  text, interactive, canAsk, onSend, onPick, onSubmit,
}: { text: string; interactive: boolean; canAsk: boolean; onSend: (t: string) => void; onPick: (n: number) => void; onSubmit: (keep: number[], remove: number[]) => void }) {
  const { text: prose, before, after, candidates, followups, pending } = parseAnswer(text);
  const review = !!candidates?.some((c) => c.relation);
  return (
    <div>
      <Md text={before.replace(/^Tip:.*$/m, '')} />
      {review && candidates && interactive && <ReviewList candidates={candidates} onSubmit={onSubmit} />}
      {candidates && candidates.length > 0 && !(review && interactive) && (
        <div className="mt-4">
          <p className="text-[11px] font-display uppercase tracking-[0.18em] text-plum font-bold mb-2">
            {interactive
              ? candidates.some((c) => c.relation)
                ? 'Tap each relative who belongs in your family · free'
                : 'Tap the right person to confirm · free'
              : `${candidates.length} possible match${candidates.length === 1 ? '' : 'es'}`}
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
        <p className="mt-4 text-xs font-mono text-teal flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-gold animate-pulse" /> Listing the people we found…
        </p>
      )}
      {(() => {
        const tip = prose.match(/^Tip:\s*(.*)$/m)?.[1];
        return tip ? <p className="mt-3 text-sm text-gray-600 italic">💡 {tip}</p> : null;
      })()}
      {followups.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {followups.map((f) => (
            <button
              key={f}
              disabled={!interactive || !canAsk}
              onClick={() => onSend(f)}
              className="text-left text-[13px] px-3 py-1.5 rounded-full border border-plum/40 text-plum bg-white hover:bg-plum hover:text-ivory transition disabled:opacity-50 disabled:hover:bg-white disabled:hover:text-plum"
            >
              {f}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ReviewList({ candidates, onSubmit }: { candidates: Candidate[]; onSubmit: (keep: number[], remove: number[]) => void }) {
  // Pre-mark the well-documented relatives as yours; everything else waits for a decision.
  const [marks, setMarks] = useState<Record<number, 'keep' | 'remove'>>(() =>
    Object.fromEntries(candidates.map((c, i) => [i + 1, c.confidence === 'verified' ? 'keep' : undefined]).filter(([, v]) => v)),
  );
  const keep = Object.keys(marks).map(Number).filter((n) => marks[n] === 'keep');
  const remove = Object.keys(marks).map(Number).filter((n) => marks[n] === 'remove');
  const verified = candidates.filter((c) => c.confidence === 'verified').length;
  const undecided = candidates.length - keep.length - remove.length;
  const set = (n: number, v: 'keep' | 'remove') => setMarks((m) => ({ ...m, [n]: m[n] === v ? (undefined as any) : v }));
  return (
    <div className="mt-4">
      <div className="bg-teal/10 border border-teal/30 rounded-lg p-3 mb-3">
        <p className="font-semibold text-charcoal text-sm">
          I found {candidates.length} relative{candidates.length === 1 ? '' : 's'}.{' '}
          {verified > 0 ? `${verified} look verified — I've marked them ✓. ` : ''}Please confirm: tap ✓ for family, ✕ for not.
        </p>
        <div className="flex gap-3 mt-2 text-xs">
          <button onClick={() => setMarks(Object.fromEntries(candidates.map((_, i) => [i + 1, 'keep'])))} className="text-teal underline font-semibold">✓ Mark all as family</button>
          <button onClick={() => setMarks({})} className="text-gray-600 underline">Clear</button>
        </div>
      </div>
      <ol className="space-y-2">
        {candidates.map((c, i) => {
          const n = i + 1;
          const m = marks[n];
          return (
            <li key={n} className={`flex gap-3 items-start p-3 rounded-lg border font-sans transition ${m === 'keep' ? 'bg-teal/10 border-teal' : m === 'remove' ? 'bg-gray-100 border-gray-200 opacity-60' : 'bg-white border-gold/40'}`}>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap gap-1 mb-1">
                  {c.relation && <span className="text-[10px] font-display uppercase tracking-wider font-bold text-teal bg-teal/10 rounded px-1.5 py-0.5">{c.relation}</span>}
                  {c.confidence && (
                    <span className={`text-[10px] uppercase tracking-wider font-bold rounded px-1.5 py-0.5 ${c.confidence === 'verified' ? 'bg-teal text-white' : c.confidence === 'likely' ? 'bg-gold/20 text-charcoal' : 'bg-gray-200 text-gray-600'}`}>
                      {c.confidence === 'verified' ? '✓ Looks verified' : c.confidence}
                    </span>
                  )}
                </span>
                <span className={`block font-semibold text-charcoal ${m === 'remove' ? 'line-through' : ''}`}>
                  {c.name}
                  {c.years && <span className="font-normal text-gray-600"> · {c.years}</span>}
                </span>
                {c.details && <span className="block text-sm text-gray-700 line-clamp-3 leading-snug mt-0.5">{c.details}</span>}
                {c.source && <a href={c.source} target="_blank" rel="noopener noreferrer" className="inline-block text-[11px] text-teal underline mt-1">View record</a>}
              </span>
              <span className="flex flex-col gap-1.5 shrink-0">
                <button onClick={() => set(n, 'keep')} aria-label={`${c.name} is family`} className={`w-11 h-11 rounded-full border-2 text-lg font-bold transition ${m === 'keep' ? 'bg-teal border-teal text-white' : 'border-teal/50 text-teal bg-white hover:bg-teal/10'}`}>✓</button>
                <button onClick={() => set(n, 'remove')} aria-label={`${c.name} is not family`} className={`w-11 h-11 rounded-full border-2 text-lg font-bold transition ${m === 'remove' ? 'bg-crimson border-crimson text-white' : 'border-gray-300 text-gray-400 bg-white hover:border-crimson hover:text-crimson'}`}>✕</button>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="sticky bottom-2 mt-3 bg-charcoal text-ivory rounded-lg border border-gold p-3 flex flex-wrap items-center justify-between gap-2 shadow-xl">
        <span className="text-xs">
          <strong className="text-goldlight">{keep.length} ✓</strong> · {remove.length} ✕{undecided ? ` · ${undecided} undecided (skipped)` : ''}
        </span>
        <button
          disabled={!keep.length}
          onClick={() => onSubmit(keep, remove)}
          className="px-4 py-2 rounded bg-goldlight text-charcoal font-display text-xs font-bold uppercase tracking-wider hover:bg-white disabled:opacity-40"
        >
          Submit {keep.length} relative{keep.length === 1 ? '' : 's'} · free
        </button>
      </div>
    </div>
  );
}

function Md({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <div className="answer font-serif text-[17px] leading-relaxed text-gray-900">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" /> }}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

function CandidateCard({ n, c, interactive, onPick }: { n: number; c: Candidate; interactive: boolean; onPick: () => void }) {
  const body = (
    <>
      <span className="shrink-0 w-8 h-8 rounded-full bg-plum text-goldlight border border-gold font-display font-bold text-sm flex items-center justify-center">{n}</span>
      <span className="min-w-0 flex-1">
        {c.relation && <span className="inline-block text-[10px] font-display uppercase tracking-wider font-bold text-teal bg-teal/10 rounded px-1.5 py-0.5 mb-1">{c.relation}</span>}
        <span className="block font-semibold text-charcoal">
          {c.name}
          {c.years && <span className="font-normal text-gray-600"> · {c.years}</span>}
        </span>
        {c.details && <span className="block text-sm text-gray-700 line-clamp-3 leading-snug mt-0.5">{c.details}</span>}
        {c.source && (
          <a href={c.source} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-block text-[11px] text-teal underline mt-1">
            View record
          </a>
        )}
      </span>
      {interactive && <span className="hidden sm:inline shrink-0 self-center text-plum font-display text-xs font-bold uppercase tracking-wider">{c.relation ? 'Confirm ✓' : 'This one →'}</span>}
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
      className="text-[11px] text-plum underline hover:text-gold"
    >
      {done ? 'Copied ✓' : 'Copy'}
    </button>
  );
}

function ModelPicker({ tiers, value, onChange, disabled }: { tiers: TierOpt[]; value: string; onChange: (t: string) => void; disabled?: boolean }) {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-center gap-1.5 text-xs" role="radiogroup" aria-label="Research model">
      <span className="text-[10px] font-display uppercase tracking-wider text-plum font-bold mr-1">Tester · Model:</span>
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
  const cost = meta.cost < 0.01 ? `$${meta.cost.toFixed(4)}` : `$${meta.cost.toFixed(3)}`;
  return (
    <div className="mt-3 pt-2 border-t border-gold/20 text-[11px] font-sans text-gray-500 flex flex-wrap gap-x-3 gap-y-1">
      <span><strong className="text-plum">{meta.modelName}</strong> ({meta.tier})</span>
      <span>Cost {cost}</span>
      <span>{meta.searches} web search{meta.searches === 1 ? '' : 'es'}</span>
      <span>{meta.seconds}s</span>
      <span>{meta.inputTokens.toLocaleString()} in / {meta.outputTokens.toLocaleString()} out tokens</span>
    </div>
  );
}
