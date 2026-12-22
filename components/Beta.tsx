'use client';
import { useEffect, useState } from 'react';
import { BETA_FREE, FEEDBACK_EMAIL } from '@/lib/free';

const OPEN = 'pw-feedback-open';
/** Opens the feedback form from anywhere on the page. */
export const openFeedback = () => window.dispatchEvent(new Event(OPEN));

/** A text link that opens the feedback form (for the footer, menus and cards). */
export function FeedbackLink({ children = 'Give us feedback', className = '' }: { children?: React.ReactNode; className?: string }) {
  return (
    <button type="button" onClick={openFeedback} className={className}>
      {children}
    </button>
  );
}

/** The strip across the top of every page: we are in beta, it is free, and we want to hear from you. */
export default function BetaBar() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [err, setErr] = useState('');
  useEffect(() => {
    const on = () => (setOpen(true), setState('idle'), setErr(''));
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
  const mailto = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('Pastworthy beta feedback')}&body=${encodeURIComponent(message)}`;
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    setErr('');
    const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, email, page: location.pathname + location.search }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok) return setState('sent'), setMessage('');
    setState('idle');
    setErr(`${j.error || 'We couldn’t send that just now.'}${j.mailto || !r ? ' You can email it to us instead, using the link below.' : ''}`);
  };
  if (!BETA_FREE) return null;
  return (
    <>
      <div className="bg-wine text-cream text-[13px] leading-[18px] px-3 py-1.5 flex items-center justify-center gap-x-2 gap-y-0.5 flex-wrap text-center">
        <span className="font-mono text-[11px] tracking-[0.18em] uppercase bg-cream text-wine rounded px-1.5 py-px">Beta</span>
        <span>Free while we’re in beta.</span>
        <button type="button" onClick={openFeedback} className="underline font-semibold">Give feedback</button>
      </div>
      {open && (
        <div className="fixed inset-0 z-[300] bg-ink/70 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Give us feedback" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-cream text-ink rounded-t-2xl sm:rounded-2xl p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[12px] tracking-[0.2em] uppercase text-wine">Beta · free</p>
                <h2 className="font-display font-semibold text-[24px] leading-[30px] mt-1">Give us feedback</h2>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close" className="shrink-0 w-9 h-9 rounded-full border border-line text-lg leading-none">×</button>
            </div>
            {state === 'sent' ? (
              <>
                <p className="mt-3 text-[16px] leading-[23px]">Thank you. Your note went straight to us, and we read every one.</p>
                <button onClick={() => setOpen(false)} className="mt-4 w-full h-12 rounded-lg bg-wine text-cream font-semibold">Done</button>
              </>
            ) : (
              <form onSubmit={send}>
                <p className="mt-2 text-[15px] leading-[22px] text-muted">Pastworthy is free while we’re in beta. All we ask is that you tell us what worked, what was confusing and what you wish it did.</p>
                <textarea required minLength={3} maxLength={4000} rows={5} autoFocus value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Your thoughts" aria-label="Your feedback" className="mt-3 w-full rounded-lg border border-line bg-white px-3 py-2 text-[16px] focus:outline-none focus:border-wine" />
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email (optional, if you’d like a reply)" aria-label="Your email, optional" autoComplete="email" className="mt-2 w-full h-12 rounded-lg border border-line bg-white px-3 text-[16px] focus:outline-none focus:border-wine" />
                {err && <p className="mt-2 text-[14px] text-wine">{err}</p>}
                <button disabled={state === 'sending' || message.trim().length < 3} className="mt-3 w-full h-12 rounded-lg bg-wine text-cream font-semibold disabled:opacity-50">{state === 'sending' ? 'Sending…' : 'Send feedback'}</button>
                <p className="mt-3 text-center text-[14px] text-muted">
                  Or email <a className="text-wine underline" href={mailto}>{FEEDBACK_EMAIL}</a>
                </p>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
