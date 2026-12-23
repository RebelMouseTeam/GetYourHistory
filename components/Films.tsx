'use client';

import { useState } from 'react';

// "Films we can make for you": the family film, films of the people we know most about, and the villains.
// Asking for one sends our team the history and pictures; the family hears back within a few business hours.

export interface FilmIdeas {
  family: { people: number; stories: number; pictures: number } | null;
  people: { name: string; years?: string; cover?: string; stories: number; pictures: number; hook?: string }[];
  villains: { names: string[]; stories: { who: string; title: string }[] } | null;
}
type Pick = { kind: 'family' | 'person' | 'villains'; person?: string; title: string };
const keyOf = (p: Pick) => (p.kind === 'family' ? 'family' : p.kind === 'villains' ? 'villains' : p.person || '');
const Play = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>
);

export default function Films({ family, me }: { family: { id: string; title: string; films: FilmIdeas; filmsAsked: { what: string; at: string }[] }; me: { name: string; email: string } }) {
  const f = family.films;
  const [asked, setAsked] = useState<Set<string>>(new Set(family.filmsAsked.map((a) => a.what)));
  const [pick, setPick] = useState<Pick | null>(null);
  const [name, setName] = useState(me.name);
  const [email, setEmail] = useState(me.email);
  const [state, setState] = useState<'form' | 'sending' | 'done'>('form');
  const [err, setErr] = useState('');
  if (!f.family && !f.people.length && !f.villains) return null;

  const open = (p: Pick) => (setPick(p), setState('form'), setErr(''));
  const send = async () => {
    if (!pick) return;
    setErr('');
    if (name.trim().length < 2) return setErr('Please tell us your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setErr('Please give an email address we can reach you at.');
    setState('sending');
    const r = await fetch('/api/video-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: family.id, name: name.trim(), email: email.trim(), kind: pick.kind, person: pick.person }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) return setState('form'), setErr(j.error || 'We couldn’t send your request just now. Please try again.');
    setAsked((s) => new Set([...s, keyOf(pick)]));
    setState('done');
  };
  const Ask = ({ p, main }: { p: Pick; main?: boolean }) =>
    asked.has(keyOf(p)) ? (
      <button onClick={() => open(p)} className="shrink-0 h-11 px-3 rounded-lg border border-line bg-white text-[14px] font-semibold text-muted whitespace-nowrap">Requested ✓</button>
    ) : (
      <button onClick={() => open(p)} className={`shrink-0 h-11 px-4 rounded-lg font-semibold text-[15px] inline-flex items-center gap-1.5 whitespace-nowrap ${main ? 'bg-wine text-cream' : 'bg-ink text-cream'}`}>
        <Play /> {main ? 'Make this film' : 'Make it'}
      </button>
    );

  return (
    <section aria-label="Films we can make for you" className="rounded-xl overflow-hidden border border-lilac/60 bg-ink text-cream">
      <div className="p-5 pb-4">
        <p className="font-mono text-[12px] tracking-[0.2em] uppercase text-rose">Tell the story</p>
        <h2 className="font-display font-semibold text-[28px] leading-[32px] mt-1">Turn {family.title.replace(/^The /, 'the ')} into a film</h2>
        <p className="text-[15px] leading-[22px] text-cream/80 mt-2">A few minutes long, with pictures and narration, so everyone in the family can watch it, including the kids. Free while we’re in beta.</p>
      </div>
      <div className="bg-cream text-ink divide-y divide-line">
        {f.family && (
          <div className="p-4">
            <p className="font-mono text-[11px] tracking-[0.14em] uppercase text-wine">We suggest starting here</p>
            <p className="font-display font-semibold text-[22px] leading-[27px] mt-0.5">The family history film</p>
            <p className="text-[14px] leading-[20px] text-muted">{f.family.people} people, {f.family.stories} stories{f.family.pictures ? `, ${f.family.pictures} pictures` : ''}. The whole story, from the oldest generation to today.</p>
            <div className="mt-3 [&>button]:w-full [&>button]:justify-center [&>button]:h-12">
              <Ask p={{ kind: 'family', title: 'The family history film' }} main />
            </div>
          </div>
        )}
        {f.people.length > 0 && (
          <div className="p-4">
            <p className="font-display font-semibold text-[17px] leading-[22px]">Films of one person</p>
            <p className="text-[14px] leading-[19px] text-muted mb-2">We know enough about these people to tell their story on its own.</p>
            <ul className="space-y-2.5">
              {f.people.map((p) => (
                <li key={p.name} className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-full bg-raised border border-line flex items-center justify-center shrink-0 font-display font-semibold text-wine" aria-hidden>{p.name[0]}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[16px] leading-[21px] truncate">{p.name}</p>
                    <p className="text-[13px] leading-[18px] text-muted truncate">{p.hook || `${p.stories} stories`}</p>
                  </div>
                  <Ask p={{ kind: 'person', person: p.name, title: `${p.name}’s film` }} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {f.villains && (
          <div className="p-4 flex items-center gap-3">
            <span className="w-12 h-12 rounded-lg bg-ink text-rose flex items-center justify-center shrink-0 font-display text-[24px]" aria-hidden>☠</span>
            <div className="min-w-0 flex-1">
              <p className="font-display font-semibold text-[19px] leading-[24px]">The villains</p>
              <p className="text-[14px] leading-[19px] text-muted">The scandals, crimes and feuds: {f.villains.names.slice(0, 3).join(', ')}{f.villains.names.length > 3 ? ` and ${f.villains.names.length - 3} more` : ''}.</p>
            </div>
            <Ask p={{ kind: 'villains', title: 'The villains film' }} />
          </div>
        )}
        <a href={`/?c=${family.id}&open=video`} className="block p-3.5 text-center text-[15px] font-semibold text-wine underline">Watch a free preview first</a>
      </div>

      {pick && (
        <div className="fixed inset-0 z-[70] bg-ink/85 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={pick.title} onClick={(e) => e.target === e.currentTarget && state !== 'sending' && setPick(null)}>
          <div className="w-full max-w-md bg-cream text-ink rounded-2xl p-5">
            {state === 'done' ? (
              <>
                <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-wine">Request received</p>
                <h3 className="font-display text-[24px] leading-[29px] font-semibold mt-1">Our team is working on your film</h3>
                <p className="text-[16px] leading-[23px] mt-2">A person on our team makes each film from your family’s history and pictures. We’ll be back to you within a few business hours, at <strong>{email.trim()}</strong>.</p>
                <button onClick={() => setPick(null)} className="mt-4 w-full h-12 rounded-lg bg-wine text-cream font-semibold">OK</button>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-wine">Make this film</p>
                    <h3 className="font-display text-[24px] leading-[29px] font-semibold mt-1">{pick.title}</h3>
                  </div>
                  <button onClick={() => setPick(null)} aria-label="Close" className="shrink-0 w-9 h-9 rounded-full border border-line text-lg leading-none">×</button>
                </div>
                <p className="text-[15px] leading-[22px] text-muted mt-2">Our team makes it from your history and pictures, and gets back to you within a few business hours.</p>
                {pick.kind === 'villains' && f.villains && (
                  <ul className="mt-3 rounded-lg bg-raised p-3 text-[14px] leading-[20px] space-y-1">
                    {f.villains.stories.map((s) => (
                      <li key={s.who + s.title}><strong>{s.who}:</strong> {s.title}</li>
                    ))}
                  </ul>
                )}
                {asked.has(keyOf(pick)) && <p className="mt-3 rounded-lg bg-raised p-3 text-[14px] leading-[20px]">You’ve already asked for this film. You can ask again if your tree has changed.</p>}
                <label className="block mt-3 text-[14px] font-semibold">Your name
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className="mt-1 w-full h-12 rounded-lg border border-line bg-white px-3 text-[16px] font-normal focus:outline-none focus:border-wine" />
                </label>
                <label className="block mt-3 text-[14px] font-semibold">Email to reach you at
                  <input value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} type="email" inputMode="email" autoComplete="email" className="mt-1 w-full h-12 rounded-lg border border-line bg-white px-3 text-[16px] font-normal focus:outline-none focus:border-wine" />
                </label>
                {err && <p className="mt-2 text-[14px] text-wine font-semibold" role="alert">{err}</p>}
                <button disabled={state === 'sending'} onClick={() => void send()} className="mt-4 w-full h-12 rounded-lg bg-wine text-cream font-semibold disabled:opacity-60">{state === 'sending' ? 'Sending your request…' : 'Request this film'}</button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
