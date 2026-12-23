'use client';

import Films, { type FilmIdeas } from '@/components/Films';
import PasswordInput from '@/components/PasswordInput';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SiteFooter, Wordmark } from '@/components/Brand';

type Purchase = { key: string; id: string; item: string | null; name: string };
type Family = {
  id: string;
  title: string;
  started?: string;
  updated_at: string;
  people: number;
  generations: number;
  stories: number;
  written: number;
  searched: number;
  limit: number;
  remaining: number;
  cover?: string;
  names: string[];
  purchases: Purchase[];
  films?: FilmIdeas;
  filmsAsked?: { what: string; at: string }[];
  canRead: boolean;
  canShare: boolean;
};
type Me = { signedIn: boolean; email?: string; name?: string; bio?: string; photo?: string; since?: string; families?: Family[] };

const ICON: Record<string, string> = { doc_full: '📖', doc_person: '📖', video_full: '🎬', video_person: '🎬', video_preview: '🎬', share: '👪', people_20: '🔎', people_100: '🔎' };
const ago = (iso: string) => {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 90) return 'just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const initials = (s = '') => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '·';

/** Resize a chosen photo to a small square JPEG (data URL) in the browser. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = bad;
      i.src = url;
    });
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const side = Math.min(img.width, img.height);
    c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
    return c.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Avatar({ photo, label, size = 72 }: { photo?: string; label: string; size?: number }) {
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photo} alt="" style={{ width: size, height: size }} className="rounded-full object-cover border-2 border-gold shrink-0" />
  ) : (
    <span style={{ width: size, height: size }} className="rounded-full bg-plum text-goldlight border-2 border-gold flex items-center justify-center font-display font-bold shrink-0" aria-hidden>
      <span style={{ fontSize: size / 2.6 }}>{initials(label)}</span>
    </span>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ageOk, setAgeOk] = useState(false);
  // Forgot the password: a one-time code by email signs you in (and can set a new password).
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [code, setCode] = useState('');
  const [newPw, setNewPw] = useState('');
  const [mail, setMail] = useState(false);
  useEffect(() => {
    fetch('/api/account').then((r) => r.json()).then((j) => setMail(!!j.mail)).catch(() => {});
  }, []);
  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    setErr('');
    const r = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) setErr(j.error || 'Something went wrong — please try again.');
    return r.ok;
  };
  const sendCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setErr('Enter your email first, then tap “Email me a code”.');
    if (await post({ action: 'code', email })) (setStep('code'), setCode(''));
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await post({ action: 'verify', email, code, newPassword: newPw || undefined })) onDone();
  };
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const r = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: mode, email, password, ageOk }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error || 'Something went wrong — please try again.');
    onDone();
  };
  const field = 'w-full rounded-lg border border-gray-300 bg-white px-3.5 py-3 text-base text-charcoal focus:outline-none focus:border-plum';
  if (step === 'code')
    return (
      <form onSubmit={verify} className="max-w-sm mx-auto bg-white rounded-xl border border-gold/40 shadow-sm p-6 space-y-3">
        <h1 className="font-display text-2xl font-semibold text-charcoal text-center">Enter your 6-digit code</h1>
        <p className="text-sm text-gray-600 text-center">If {email.trim()} has an account, a code is on its way. It can take a minute; check spam too.</p>
        <input className={`${field} tracking-[0.4em] text-center font-mono`} required inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus placeholder="000000" aria-label="Code" value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} />
        <PasswordInput className={field} autoComplete="new-password" minLength={8} placeholder="New password (optional)" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
        {err && <p className="text-sm text-crimson">{err}</p>}
        <button disabled={busy || code.length !== 6} className="w-full rounded-lg bg-charcoal text-white font-semibold py-3 disabled:opacity-60">{busy ? 'One moment…' : 'Sign in'}</button>
        <p className="flex justify-between text-sm">
          <button type="button" disabled={busy} onClick={() => void sendCode()} className="text-teal font-semibold underline">Send a new code</button>
          <button type="button" onClick={() => (setStep('form'), setErr(''))} className="text-gray-600 underline">Back</button>
        </p>
      </form>
    );
  return (
    <form onSubmit={go} className="max-w-sm mx-auto bg-white rounded-xl border border-gold/40 shadow-sm p-6 space-y-3">
      <h1 className="font-display text-2xl font-semibold text-charcoal text-center">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
      <p className="text-sm text-gray-600 text-center">{mode === 'signin' ? 'Sign in to pick up where you left off.' : 'Save your families and everything you find.'}</p>
      <input className={field} type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <PasswordInput className={field} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} placeholder={mode === 'signin' ? 'Password' : 'Password (8+ characters)'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'signup' ? 8 : undefined} />
      {mode === 'signup' && (
        <label className="flex items-start gap-2.5 text-[15px] leading-[21px] text-left">
          <input type="checkbox" required checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#8A2340]" />
          <span>I’m 18 or older, or I have a parent or guardian’s OK to use Pastworthy.</span>
        </label>
      )}
      {err && <p className="text-sm text-crimson">{err}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-charcoal text-white font-semibold py-3 disabled:opacity-60">{busy ? 'One moment…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
      {mode === 'signin' && mail && (
        <button type="button" disabled={busy} onClick={() => void sendCode()} className="block w-full text-center text-sm text-teal font-semibold underline">
          Forgot your password? Email me a code
        </button>
      )}
      <p className="text-sm text-center text-gray-600">
        {mode === 'signin' ? 'New here? ' : 'Already have an account? '}
        <button type="button" onClick={() => (setMode(mode === 'signin' ? 'signup' : 'signin'), setErr(''))} className="text-teal font-semibold underline">
          {mode === 'signin' ? 'Create an account' : 'Sign in'}
        </button>
      </p>
    </form>
  );
}

function ProfileCard({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(me.name || '');
  const [bio, setBio] = useState(me.bio || '');
  const [photo, setPhoto] = useState(me.photo || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const save = async () => {
    setBusy(true);
    setErr('');
    const r = await fetch('/api/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, bio, photo }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error || 'Couldn’t save — please try again.');
    setEditing(false);
    onSaved();
  };
  const label = me.name || me.email || '';
  if (!editing)
    return (
      <section className="bg-white rounded-xl border border-gold/40 p-5 flex gap-4 items-start">
        <Avatar photo={me.photo} label={label} />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-semibold text-charcoal leading-tight truncate">{me.name || 'Your profile'}</h1>
          <p className="text-sm text-gray-500 truncate">{me.email}</p>
          {me.bio ? <p className="text-[15px] text-gray-700 mt-2 whitespace-pre-line">{me.bio}</p> : null}
          <button onClick={() => setEditing(true)} className="mt-3 text-sm font-semibold text-teal underline">
            {me.name || me.bio || me.photo ? 'Edit profile' : 'Add a photo, your name and a short bio'}
          </button>
        </div>
      </section>
    );
  const field = 'w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-base text-charcoal focus:outline-none focus:border-plum';
  return (
    <section className="bg-white rounded-xl border border-gold/40 p-5 space-y-3">
      <div className="flex items-center gap-4">
        <Avatar photo={photo} label={name || me.email || ''} />
        <div className="flex flex-col items-start gap-1">
          <button onClick={() => file.current?.click()} className="text-sm font-semibold text-teal underline">{photo ? 'Change photo' : 'Upload a photo'}</button>
          {photo && (
            <button onClick={() => setPhoto('')} className="text-sm text-gray-500 underline">
              Remove photo
            </button>
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) setPhoto(await shrink(f).catch(() => photo));
            }}
          />
        </div>
      </div>
      <label className="block text-sm font-semibold text-gray-700">
        Your name <span className="font-normal text-gray-400">(optional)</span>
        <input className={`${field} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mayra Rocha" maxLength={80} />
      </label>
      <label className="block text-sm font-semibold text-gray-700">
        A little about you <span className="font-normal text-gray-400">(optional)</span>
        <textarea className={`${field} mt-1`} rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Which families are you tracing? Where are your people from?" maxLength={600} />
      </label>
      {err && <p className="text-sm text-crimson">{err}</p>}
      <div className="flex gap-2">
        <button onClick={() => void save()} disabled={busy} className="flex-1 rounded-lg bg-charcoal text-white font-semibold py-2.5 disabled:opacity-60">
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button onClick={() => (setEditing(false), setName(me.name || ''), setBio(me.bio || ''), setPhoto(me.photo || ''))} className="flex-1 rounded-lg border border-gray-300 font-semibold py-2.5 text-charcoal">
          Cancel
        </button>
      </div>
    </section>
  );
}

function FamilyCard({ f }: { f: Family }) {
  const used = Math.min(100, Math.round((100 * f.searched) / Math.max(1, f.limit)));
  return (
    <article className="bg-white rounded-xl border border-gold/40 overflow-hidden">
      <div className="flex gap-4 p-4">
        {/* Each family as its book (Figma: the wine family book). */}
        <span className="relative w-[76px] h-[100px] rounded-r rounded-l-sm bg-wine shrink-0 shadow-[0_6px_14px_rgba(38,29,45,0.25)]" aria-hidden>
          <span className="absolute inset-y-0 left-1.5 w-px bg-cream/40" />
          <span className="absolute inset-1.5 left-3 border border-cream/40 rounded-[2px] flex flex-col items-center justify-center text-center px-1">
            <span className="font-display font-semibold text-cream text-[11px] leading-[1.15]">{f.title}</span>
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl font-semibold text-charcoal leading-tight">{f.title}</h3>
          <p className="text-xs text-gray-500 mt-0.5">Updated {ago(f.updated_at)}</p>
          {f.written > 0 ? (
            <a href={`/f/${f.id}`} className="inline-block mt-1.5 text-xs font-bold uppercase tracking-wider bg-teal text-white rounded px-2 py-0.5">
              📖 {f.written} {f.written === 1 ? 'story' : 'stories'} ready · Read
            </a>
          ) : (
            <span className="inline-block mt-1.5 text-xs font-semibold text-gray-500 bg-parchment border border-gold/40 rounded px-2 py-0.5">Stories not written yet</span>
          )}
          <p className="text-sm text-gray-700 mt-2">
            <strong>{f.people}</strong> {f.people === 1 ? 'person' : 'people'} · <strong>{f.generations}</strong> {f.generations === 1 ? 'generation' : 'generations'} · <strong>{f.stories}</strong> {f.stories === 1 ? 'story' : 'stories'}
          </p>
          {f.names.length > 0 && <p className="text-xs text-gray-500 mt-1 line-clamp-1">{f.names.join(', ')}</p>}
        </div>
      </div>
      <div className="px-4 pb-3">
        <div className="flex justify-between text-xs text-gray-600 mb-1">
          <span>
            {f.searched} of {f.limit} people searched
          </span>
          <span className={f.remaining > 0 ? 'text-teal font-semibold' : 'text-crimson font-semibold'}>{f.remaining > 0 ? `${f.remaining} left` : 'All used'}</span>
        </div>
        <div className="h-1.5 rounded-full bg-gold/15 overflow-hidden">
          <div className="h-full bg-teal" style={{ width: `${used}%` }} />
        </div>
        {f.purchases.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {f.purchases.map((p) => (
              <span key={p.key} className="text-xs rounded-full bg-parchment border border-gold/40 px-2 py-0.5 text-charcoal">
                {ICON[p.id] || '★'} {p.item ? `${p.name.replace(/\s*\(.*\)$/, '')}: ${p.item}` : p.name.replace(/\s*\(.*\)$/, '')}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-4 border-t border-gold/30 text-sm font-semibold">
        <Link href={`/?c=${f.id}`} className="py-3 text-center bg-charcoal text-white">
          Continue
        </Link>
        <a href={`/f/${f.id}`} className="py-3 text-center text-plum border-l border-gold/30">
          📖 History
        </a>
        <Link href={`/?c=${f.id}&open=video`} className="py-3 text-center text-plum border-l border-gold/30">
          🎬 Film
        </Link>
        <Link href={`/?c=${f.id}&open=share`} className="py-3 text-center text-plum border-l border-gold/30">
          👪 Share
        </Link>
      </div>
    </article>
  );
}

export default function AccountPage() {
  const [me, setMe] = useState<Me | null>(null);
  const load = useCallback(async () => {
    const r = await fetch('/api/me', { cache: 'no-store' });
    setMe(await r.json().catch(() => ({ signedIn: false })));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const logout = async () => {
    await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signout' }) });
    window.location.href = '/';
  };
  const fams = me?.families || [];
  const purchases = fams.flatMap((f) => f.purchases.map((p) => ({ ...p, family: f })));
  return (
    <>
      <header className="bg-ink text-cream border-b border-lilac/40">
        <div className="max-w-3xl mx-auto px-5 h-16 flex items-center justify-between gap-3">
          <Link href="/" aria-label="Home">
            <Wordmark tone="light" size={26} />
          </Link>
          {me?.signedIn && (
            <button onClick={() => void logout()} className="text-sm font-semibold text-cream border border-lilac rounded px-3 py-1.5 hover:bg-white/10">
              Log out
            </button>
          )}
        </div>
      </header>
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-6 space-y-6">
        {!me ? (
          <p className="text-center text-gray-500 py-20">Loading…</p>
        ) : !me.signedIn ? (
          <div className="py-8">
            <SignIn onDone={() => void load()} />
          </div>
        ) : (
          <>
            {/* First thing on coming back: the films this family's history can become. */}
            {fams.filter((f) => f.films && (f.films.family || f.films.people.length || f.films.villains)).slice(0, 2).map((f) => (
              <Films key={f.id} family={{ id: f.id, title: f.title, films: f.films!, filmsAsked: f.filmsAsked || [] }} me={{ name: me.name || '', email: me.email || '' }} />
            ))}
            {fams.length > 0 && !fams.some((f) => f.films && (f.films.family || f.films.people.length || f.films.villains)) && (
              <section className="rounded-xl bg-ink text-cream p-5">
                <p className="font-mono text-[12px] tracking-[0.2em] uppercase text-rose">Tell the story</p>
                <h2 className="font-display font-semibold text-[24px] leading-[29px] mt-1">Your family film is a few stories away</h2>
                <p className="text-[15px] leading-[22px] text-cream/80 mt-2">Confirm a few more people and we’ll have enough to turn your family’s history into a film.</p>
                <Link href={`/?c=${fams[0].id}`} className="mt-4 inline-flex items-center justify-center h-12 px-5 rounded-lg bg-wine text-cream font-semibold">Continue your family</Link>
              </section>
            )}
            {purchases.length > 0 && <section>
              <h2 className="font-display text-2xl font-semibold text-charcoal mb-3">Your purchases</h2>
              {purchases.length ? (
                <ul className="bg-white rounded-xl border border-gold/40 divide-y divide-gold/20">
                  {purchases.map((p) => (
                    <li key={`${p.family.id}-${p.key}`}>
                      <a
                        href={p.id.startsWith('doc') ? `/f/${p.family.id}` : `/?c=${p.family.id}${p.id.startsWith('video') ? '&open=video' : p.id === 'share' ? '&open=share' : ''}`}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-parchment"
                      >
                        <span className="text-xl" aria-hidden>
                          {ICON[p.id] || '★'}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-charcoal truncate">{p.item ? `${p.name.replace(/\s*\(.*\)$/, '')} — ${p.item}` : p.name.replace(/\s*\(.*\)$/, '')}</span>
                          <span className="block text-xs text-gray-500">{p.family.title}</span>
                        </span>
                        <span className="text-teal text-sm font-semibold">Open ›</span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-gray-600 text-[15px]">
                  Nothing yet. Your documents, videos and share links will be kept here. <Link href="/pricing" className="text-teal underline">See pricing</Link>
                </p>
              )}
            </section>}

            <section>
              <div className="flex items-end justify-between gap-3 mb-3">
                <h2 className="font-display text-2xl font-semibold text-charcoal">My books</h2>
                <Link href="/?new=1" className="text-sm font-semibold text-teal underline whitespace-nowrap">
                  ＋ Start a new family
                </Link>
              </div>
              {fams.length ? (
                <div className="space-y-4">
                  {fams.map((f) => (
                    <FamilyCard key={f.id} f={f} />
                  ))}
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-dashed border-gold/60 p-6 text-center">
                  <p className="text-gray-700">You haven&apos;t started a family yet.</p>
                  <Link href="/?new=1" className="inline-block mt-3 rounded-lg bg-charcoal text-white font-semibold px-5 py-2.5">
                    Start with one name
                  </Link>
                </div>
              )}
            </section>

            <ProfileCard me={me} onSaved={() => void load()} />

            <div className="pt-2 pb-8 text-center">
              <button onClick={() => void logout()} className="w-full max-w-sm rounded-lg border border-gray-300 bg-white py-3 font-semibold text-charcoal">
                Log out
              </button>
              <p className="text-xs text-gray-400 mt-3">Signed in as {me.email}</p>
            </div>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
