'use client';
import { useEffect, useState, type ReactNode } from 'react';

// Beta tools: start over as a brand-new user without clearing cookies by hand.
// Shown only while tester mode is on (ALLOW_TEST_BYPASS is not "false").

type Info = { visitor: string; mine: { families: number; uploads: number; questionsUsed: number; account: string | null }; wipeAll: boolean };
type Action = 'fresh' | 'delete' | 'wipe';

export default function BetaPanel({ onClose, children }: { onClose: () => void; children?: ReactNode }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [code, setCode] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch('/api/beta', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => (j.error ? setErr(j.error) : setInfo(j)))
      .catch(() => setErr('Could not load beta tools.'));
  }, []);

  async function go(action: Action) {
    setBusy(true);
    setErr('');
    const r = await fetch('/api/beta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, code }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setErr(j.error || 'Something went wrong.');
      setBusy(false);
      return;
    }
    try {
      sessionStorage.clear();
    } catch {}
    window.location.href = '/';
  }

  const m = info?.mine;
  const summary = m
    ? [
        `${m.families} famil${m.families === 1 ? 'y' : 'ies'}`,
        `${m.uploads} upload${m.uploads === 1 ? '' : 's'}`,
        `${m.questionsUsed} question${m.questionsUsed === 1 ? '' : 's'} used`,
        m.account ? `account ${m.account}` : 'no account',
      ].join(' · ')
    : 'Loading…';

  const options: { id: Action; title: string; text: string; button: string; danger?: boolean }[] = [
    {
      id: 'fresh',
      title: 'Start fresh as a new visitor',
      text: 'This browser becomes a brand-new visitor with 0 questions used and no families. Your current data stays saved (sign in again to get it back).',
      button: 'Start fresh',
    },
    {
      id: 'delete',
      title: 'Delete my data and start over',
      text: 'Permanently deletes this visitor’s families, uploaded files, question counts and account, then starts fresh. People added to the shared archive stay, as they would for real users.',
      button: 'Delete my data',
      danger: true,
    },
  ];
  if (info?.wipeAll)
    options.push({
      id: 'wipe',
      title: 'Wipe the whole beta',
      text: 'Deletes EVERY tester’s data: all visitors, accounts, families, uploaded files and the entire people archive. Use it to give the next round of testers a clean site.',
      button: 'Wipe everything',
      danger: true,
    });

  const needWord = confirm === 'wipe' ? 'WIPE' : 'DELETE';
  const ready = confirm === 'fresh' || (typed.trim().toUpperCase() === needWord && (confirm !== 'wipe' || code.length > 0));

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center overflow-y-auto p-3 sm:p-8" onClick={() => !busy && onClose()}>
      <div className="bg-parchment w-full max-w-lg rounded-lg border-2 border-gold shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="bg-charcoal text-ivory rounded-t-lg px-5 py-4 flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-sm tracking-[0.25em] text-goldlight uppercase">Beta tools</p>
            <h2 className="font-display text-xl font-semibold">Tester settings</h2>
          </div>
          <button onClick={onClose} disabled={busy} className="text-goldlight text-2xl leading-none" aria-label="Close">×</button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 text-charcoal">
          <div className="rounded border border-gold/40 bg-white/70 px-3 py-2 text-sm">
            <span className="font-semibold text-plum">This browser{info ? ` (visitor ${info.visitor}…)` : ''}:</span> {summary}
          </div>

          {children && (
            <div className="rounded border border-gold/40 bg-white/60 p-3">
              <h3 className="font-display font-bold text-plum">Research model</h3>
              <p className="text-sm text-gray-700 mt-1 mb-2">Used for your next questions. Each answer shows its model and cost.</p>
              {children}
            </div>
          )}

          {options.map((o) => (
            <div key={o.id} className={`rounded border p-3 ${o.danger ? 'border-crimson/40' : 'border-gold/40'} bg-white/60`}>
              <h3 className="font-display font-bold text-plum">{o.title}</h3>
              <p className="text-sm text-gray-700 mt-1">{o.text}</p>

              {confirm === o.id ? (
                <div className="mt-3 space-y-2">
                  {o.id === 'wipe' && (
                    <input
                      type="password"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="Admin code"
                      className="w-full rounded border border-gold/60 px-3 py-2 text-base"
                      autoComplete="off"
                    />
                  )}
                  {o.id !== 'fresh' && (
                    <input
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      placeholder={`Type ${needWord} to confirm`}
                      className="w-full rounded border border-gold/60 px-3 py-2 text-base"
                      autoCapitalize="characters"
                      autoComplete="off"
                    />
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={() => go(o.id)}
                      disabled={!ready || busy}
                      className={`px-4 py-2 rounded text-sm font-semibold text-ivory disabled:opacity-40 ${o.danger ? 'bg-crimson' : 'bg-plum'}`}
                    >
                      {busy ? 'Working…' : o.id === 'fresh' ? 'Yes, start fresh' : `Yes, ${o.button.toLowerCase()}`}
                    </button>
                    <button onClick={() => { setConfirm(null); setTyped(''); setCode(''); }} disabled={busy} className="px-4 py-2 rounded text-sm border border-gold/60">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => { setConfirm(o.id); setTyped(''); setErr(''); }}
                  disabled={busy || !info}
                  className={`mt-3 px-4 py-2 rounded text-sm font-semibold border ${o.danger ? 'border-crimson text-crimson hover:bg-crimson/10' : 'border-plum text-plum hover:bg-plum/10'}`}
                >
                  {o.button}
                </button>
              )}
            </div>
          ))}

          {info && !info.wipeAll && (
            <p className="text-xs text-gray-500">To wipe every tester’s data at once, set BETA_ADMIN_CODE in Vercel (6+ characters).</p>
          )}
          {err && <p className="text-sm text-crimson font-semibold">{err}</p>}
        </div>
      </div>
    </div>
  );
}
