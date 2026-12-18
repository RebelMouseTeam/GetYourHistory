'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { TIERS } from '@/lib/pricing';
import type { Sku } from '@/lib/types';

export function CheckoutModal({
  projectId,
  sku,
  paymentsLive,
  onClose,
}: {
  projectId: string;
  sku: Sku;
  paymentsLive: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState('');
  const [err, setErr] = useState('');
  const t = TIERS[sku];

  async function go() {
    setErr('');
    setStep(paymentsLive ? 'Opening secure Stripe checkout…' : '✓ Embedding archival portraits & GIS maps into word/media/…');
    const r = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId, sku }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setStep('');
      return setErr(j.error || 'Checkout is unavailable right now.');
    }
    if (j.url) {
      window.location.href = j.url;
      return;
    }
    // Team demo unlock (Stripe not configured yet)
    await new Promise((res) => setTimeout(res, 650));
    setStep('✓ Rendering all silent-readable 16:9 & 9:16 video scenes…');
    const d = await fetch('/api/checkout/demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId, sku }),
    });
    if (!d.ok) {
      setStep('');
      return setErr('Demo unlock is not available.');
    }
    await new Promise((res) => setTimeout(res, 650));
    router.push(`/p/${projectId}/library`);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-ivory double-frame rounded-lg max-w-md w-full p-6 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gold/30 pb-3">
          <h4 className="font-display text-base font-bold text-charcoal">Unlock Family Heirloom Deliverable</h4>
          <button onClick={onClose} className="text-gray-500 hover:text-charcoal font-bold" aria-label="Close">✕</button>
        </div>
        <div className="p-3 rounded bg-parchment border border-gold/40 text-xs space-y-1">
          <div className="font-bold text-plum">{t.name}</div>
          <div className="text-gray-700">
            Selected Tier Price: <strong>${t.price}</strong>{' '}
            {paymentsLive ? '(One-time payment • Instant download • Secure checkout by Stripe)' : '(Free $0 Demo Bypass Enabled for Team Review)'}
          </div>
        </div>
        {step && (
          <div className="p-3 rounded bg-charcoal text-ivory text-xs font-mono space-y-1.5">
            <div className="text-goldlight font-sans font-bold">{paymentsLive ? 'Connecting to Stripe…' : 'Compiling Embedded Deliverables…'}</div>
            <div>{step}</div>
          </div>
        )}
        {err && <p className="text-xs text-crimson">{err}</p>}
        <div className="flex items-center justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 rounded border border-gray-300 text-xs font-semibold text-gray-700">Cancel</button>
          <button
            onClick={go}
            disabled={!!step}
            className="px-5 py-2.5 rounded bg-plum text-goldlight border border-gold font-display text-xs uppercase tracking-wider font-bold hover:bg-charcoal transition disabled:opacity-60"
          >
            {paymentsLive ? `Continue to Secure Checkout — $${t.price} →` : 'Instant $0 Team Demo Unlock →'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Pricing({ onSelect }: { onSelect: (s: Sku) => void }) {
  const outlineBtn =
    'mt-5 w-full py-2.5 rounded border border-gold text-goldlight font-display text-xs uppercase tracking-wider font-bold hover:bg-gold hover:text-charcoal transition';
  return (
    <div id="pricing" className="bg-charcoal text-ivory p-6 sm:p-8 rounded-lg border border-gold shadow-xl space-y-6 scroll-mt-28">
      <div className="text-center">
        <p className="font-display text-xs tracking-[0.24em] text-goldlight uppercase">Step 4 • Unlock &amp; Download Forever</p>
        <h3 className="font-display text-2xl font-semibold mt-1">Choose Your Family Heirloom Edition</h3>
        <p className="text-xs text-ivory/75 mt-1">One-time purchase • Instant access • Yours to keep, print and share with the whole family.</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white/5 border border-gold/40 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-display uppercase tracking-wider text-goldlight">Illustrated Document</div>
            <div className="text-2xl font-bold mt-1">$39</div>
            <ul className="mt-3 space-y-1.5 text-xs text-ivory/85">
              <li>✓ Full 5-Chapter Historian Chronicle (.DOCX &amp; PDF)</li>
              <li>✓ All Physically Embedded Archival Portraits &amp; Maps</li>
              <li>✓ 10-Generation Pedigree &amp; Master Register</li>
            </ul>
          </div>
          <button onClick={() => onSelect('DOC')} className={outlineBtn}>Select Document — $39</button>
        </div>
        <div className="bg-plum border-2 border-goldlight rounded-lg p-5 flex flex-col justify-between shadow-lg relative">
          <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-goldlight text-charcoal text-[10px] font-display font-bold uppercase tracking-wider whitespace-nowrap">
            Most Popular Heirloom Gift
          </span>
          <div>
            <div className="text-xs font-display uppercase tracking-wider text-goldlight">Complete Chronicle + Video Bundle</div>
            <div className="text-2xl font-bold mt-1">
              $59 <span className="text-xs font-normal line-through text-ivory/50">$68</span>
            </div>
            <ul className="mt-3 space-y-1.5 text-xs text-ivory/95">
              <li>✓ Everything in Illustrated Document (.DOCX &amp; PDF)</li>
              <li>✓ Full Silent-Readable Archival Zoom Video (16:9 TV + 9:16 Social)</li>
              <li>✓ Video Storyboard Export</li>
            </ul>
          </div>
          <button onClick={() => onSelect('BUNDLE')} className="mt-5 w-full py-2.5 rounded bg-goldlight text-charcoal font-display text-xs uppercase tracking-wider font-bold hover:bg-white transition">
            Unlock Complete Bundle — $59
          </button>
        </div>
        <div className="bg-white/5 border border-gold/40 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-display uppercase tracking-wider text-goldlight">Archival Story Video Only</div>
            <div className="text-2xl font-bold mt-1">$29</div>
            <ul className="mt-3 space-y-1.5 text-xs text-ivory/85">
              <li>✓ Full Multi-Chapter Pan &amp; Zoom Story Video</li>
              <li>✓ Black &amp; White Family Intro + Bold Relationship Captions</li>
              <li>✓ Both 16:9 Widescreen &amp; 9:16 WhatsApp/Reels Formats</li>
            </ul>
          </div>
          <button onClick={() => onSelect('VIDEO')} className={outlineBtn}>Select Video Only — $29</button>
        </div>
      </div>
    </div>
  );
}
