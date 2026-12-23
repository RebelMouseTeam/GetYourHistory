'use client';

import { useRef, useState } from 'react';
import { SiteFooter } from './Brand';
import Tree from './Tree';
import { listPrice as price, PEOPLE_PACK, SMALL_PACK, FREE_PEOPLE } from '@/lib/products';
import { BETA_FREE } from '@/lib/free';
import { FeedbackLink } from './Beta';

// The signed-out home, built from the Figma "Home" frames: a dark album-cover hero with the growing
// tree and the chat box, How it works (with two phones), Pricing (with the book), Questions, footer.

const STEPS = [
  ['Start with one name', 'A parent or grandparent, even just a name and a place.'],
  ['Confirm your people', 'Tap Yes on the relatives you recognize. We keep searching their families.'],
  ['Read their biographies', 'Their lives, their places and the surprises your family never knew.'],
  ['Share it', 'Send the film or PDF to the family WhatsApp group, or post it on your socials.'],
];

export const FAQ = [
  ['What counts as one person?', 'Each relative you confirm with Yes. Saying No is always free.'],
  ['Is it a subscription?', 'No. Everything is a one-time purchase, yours to keep and share.'],
  ['Is it really free?', 'Yes. While Pastworthy is in beta, everything is free: searches, stories, films, documents and sharing. No card is asked for and nothing is charged. In return we ask for your feedback, using the “Give us feedback” link at the top of every page.'],
  ['How do I share?', 'Download a PDF or a film in one tap and send it anywhere: WhatsApp, Instagram, Facebook, TikTok or email. Or share a private link for $0.99.'],
  ['Where does the information come from?', 'Public historical records: civil and church registers, censuses, immigration and military records, newspapers, obituaries and published family histories. Every fact links to its source.'],
];

type UploadProps = { onUpload?: (files: FileList, root: string) => void; working?: string; problem?: string };

/** Where to find the family tree file on the sites people use most. */
const GEDCOM_HELP: [string, string][] = [
  ['Ancestry', 'Open your tree, then Tree Settings (under the tree’s name or the “More” menu). Under “Manage your tree”, tap Export tree, then Download your GEDCOM file. Only the tree’s owner can do this, and photos are not included in the file.'],
  ['MyHeritage', 'Hover over Family tree, choose Manage trees, then Export to GEDCOM next to your tree.'],
  ['FamilySearch', 'Go to familysearch.org/innovate/export and download your tree. It saves up to eight generations.'],
  ['Geni', 'Open the Family tab, then Share your tree, then Export. Geni emails you a link to the file.'],
  ['Family Tree Maker, RootsMagic and other apps', 'Look in the File menu for Export, and choose GEDCOM as the format.'],
];

/** "I've already done my research": upload everything, and we rebuild the tree without searching. */
function ResearchUpload({ onUpload, working, problem }: UploadProps) {
  const input = useRef<HTMLInputElement>(null);
  const [root, setRoot] = useState('');
  return (
    <div className="rounded-lg bg-cream text-ink p-4 text-left">
      <p className="font-display font-semibold text-[20px] leading-[25px]">Upload everything you have</p>
      <ul className="mt-2 space-y-2 text-[15px] leading-[21px]">
        <li><strong>Your family tree file</strong> (GEDCOM, ending in .ged). We rebuild your whole tree at once, with nothing to search or confirm.</li>
        <li><strong>Photos of people, photos of family trees, letters and documents.</strong> These are what make the most beautiful film, so add as many as you can.</li>
      </ul>
      <details className="mt-3 rounded-lg bg-raised px-3 py-2.5 text-[14px] leading-[20px]">
        <summary className="cursor-pointer font-semibold text-wine">Where do I find my GEDCOM file?</summary>
        <p className="mt-2 text-muted">A GEDCOM is the standard file every family tree site can save your tree as. You download it from the site where you built your tree, then upload it here.</p>
        <dl className="mt-2 space-y-2">
          {GEDCOM_HELP.map(([site, how]) => (
            <div key={site}>
              <dt className="font-semibold">{site}</dt>
              <dd className="text-muted">{how}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-muted">No file? Upload a photo or screenshot of your tree instead and we’ll read the names from it.</p>
      </details>
      <label className="block mt-3 text-[14px] font-semibold">
        Who is the tree about? <span className="font-normal text-muted">(optional)</span>
        <input value={root} onChange={(e) => setRoot(e.target.value)} maxLength={120} placeholder="For example, your own name" className="mt-1 w-full h-12 rounded-lg border border-line bg-white px-3 text-[16px] font-normal focus:outline-none focus:border-wine" />
      </label>
      <input ref={input} type="file" multiple accept="image/*,.pdf,application/pdf,.ged,.gedcom" className="hidden" onChange={(e) => { if (e.target.files?.length) onUpload?.(e.target.files, root.trim()); e.target.value = ''; }} />
      <button disabled={!!working} onClick={() => input.current?.click()} className="mt-3 w-full h-14 rounded bg-wine hover:bg-winehover text-cream font-semibold text-[17px] disabled:opacity-70">
        {working || 'Choose files to upload'}
      </button>
      {problem && !working && <p className="mt-2 text-[14px] font-semibold text-wine" role="alert">{problem}</p>}
      <p className="mt-2 text-[13px] leading-[18px] text-muted">Up to 20 files at a time. Your files stay private to your family.</p>
    </div>
  );
}

export function Hero({ children, invited, onUpload, working, problem }: { children: React.ReactNode; invited?: boolean } & UploadProps) {
  // The first step of any new tree: has the family already done research, or do we start it?
  const [mode, setMode] = useState<'search' | 'have'>('search');
  const tab = (on: boolean) => `flex-1 min-h-[56px] px-3 py-2 rounded-md text-[15px] leading-[19px] font-semibold border ${on ? 'bg-cream text-ink border-cream' : 'bg-transparent text-cream border-lilac/70'}`;
  return (
    <section className="bg-ink text-cream p-2 sm:p-4">
      <div className="rounded-lg border border-lilac/70 max-w-[1408px] mx-auto">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-10 lg:px-[104px] pt-6 pb-8 sm:py-12 lg:py-14 grid lg:grid-cols-[1fr_406px] gap-6 lg:gap-16 items-center">
          <div className="order-2 lg:order-1 min-w-0">
            {invited && <p className="font-mono text-[13px] tracking-[0.3em] uppercase text-rose mb-3">A relative shared their history with you</p>}
            <h1 className="font-display font-semibold text-[46px] leading-[52px] sm:text-[62px] sm:leading-[68px] tracking-[-0.02em] text-center lg:text-left">
              Your family’s history,
              <br />
              told as a film
            </h1>
            <p className="mt-3 text-[18px] leading-[26px] text-goldlight text-center lg:text-left max-w-[560px] mx-auto lg:mx-0">
              We find your relatives in the records, uncover their stories and turn them into short films the whole family will watch, kids included.
            </p>
            <p className="mt-2 text-[15px] leading-[22px] text-cream/85 text-center lg:text-left max-w-[560px] mx-auto lg:mx-0">
              Plus digital and printable family books, made to be kept and handed from one generation to the next.
            </p>
            <div id="start" className="mt-6 max-w-[560px] mx-auto lg:mx-0 min-w-0 scroll-mt-20">
              <p className="font-mono text-[12px] tracking-[0.18em] uppercase text-rose text-center lg:text-left mb-2">Step 1 · Where are you starting from?</p>
              <div className="flex gap-2" role="tablist" aria-label="Where are you starting from?">
                <button role="tab" aria-selected={mode === 'search'} onClick={() => setMode('search')} className={tab(mode === 'search')}>Start the research for me</button>
                <button role="tab" aria-selected={mode === 'have'} onClick={() => setMode('have')} className={tab(mode === 'have')}>I’ve already done my research</button>
              </div>
              <div className="mt-3">
                {mode === 'search' ? (
                  <>
                    <p className="text-[15px] leading-[22px] text-cream/80 text-center lg:text-left mb-3">We find your relatives for you. Start with one branch, like a grandparent on your mom’s or dad’s side.</p>
                    {children}
                  </>
                ) : (
                  <ResearchUpload onUpload={onUpload} working={working} problem={problem} />
                )}
              </div>
            </div>
            {BETA_FREE && (
              <p className="mt-4 text-[15px] leading-[22px] text-cream/90 text-center lg:text-left">
                <span className="font-mono text-[11px] tracking-[0.18em] uppercase bg-rose text-cream rounded px-1.5 py-px mr-2 align-middle">Beta</span>
                Free while we’re in beta: every search, story, film and download. All we ask is your <FeedbackLink className="underline font-semibold">feedback</FeedbackLink>.
              </p>
            )}
          </div>
          <div className="order-1 lg:order-2 flex justify-center">
            <Tree width={260} empty letter="?" className="block lg:hidden" />
            <Tree width={380} empty letter="?" className="hidden lg:block" />
          </div>
        </div>
      </div>
    </section>
  );
}

/** The pitch: Pastworthy tells the story, it doesn't only find it. */
export function FilmPitch() {
  const films = [
    { k: 'Start here', t: 'The family film', d: 'Where your family came from and how it got here, generation by generation, in a few minutes.' },
    { k: 'One life', t: 'A film of one person', d: 'The great-grandfather who crossed an ocean. The grandmother who ran the town. Their story on its own.' },
    { k: 'The good stuff', t: 'The villains', d: 'Every family has them: the scandals, the feuds, the ones who ended up in the newspaper.' },
  ];
  return (
    <section className="bg-ink text-cream">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-10 py-12 sm:py-20">
        <p className="font-mono text-[13px] tracking-[0.3em] uppercase text-rose">Don’t just find the stories. Tell them.</p>
        <h2 className="font-display font-semibold text-[34px] leading-[40px] sm:text-[46px] sm:leading-[52px] tracking-[-0.02em] mt-2 max-w-[760px]">A family tree nobody reads becomes a film everybody watches</h2>
        <p className="text-[18px] leading-[27px] text-cream/85 mt-4 max-w-[680px]">
          Names and dates don’t hold a ten-year-old’s attention. A three-minute film with real photographs, maps and a narrator does. We write the stories from the records, then turn them into films made to be watched on a phone and passed around the family.
        </p>
        <ul className="mt-8 grid sm:grid-cols-3 gap-4">
          {films.map((f) => (
            <li key={f.t} className="rounded-lg border border-lilac/60 p-5">
              <span className="w-11 h-11 rounded-full bg-wine flex items-center justify-center" aria-hidden>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="#FAF5EC"><path d="M8 5v14l11-7z" /></svg>
              </span>
              <p className="font-mono text-[12px] tracking-[0.18em] uppercase text-rose mt-4">{f.k}</p>
              <h3 className="font-display font-semibold text-[23px] leading-[28px] mt-1">{f.t}</h3>
              <p className="text-[16px] leading-[24px] text-cream/80 mt-2">{f.d}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8 rounded-lg border border-lilac/60 p-5 sm:p-6 sm:flex sm:items-center sm:gap-6">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[12px] tracking-[0.18em] uppercase text-rose">And to keep</p>
            <h3 className="font-display font-semibold text-[26px] leading-[31px] mt-1">Family books, digital and printable</h3>
            <p className="text-[16px] leading-[24px] text-cream/80 mt-2">
              The whole history as a book: every person, story, photograph, map and source, laid out like a magazine feature. Read it on any screen, share it with a private link, or download it to print and bind. It’s made to sit on a shelf and be handed from one generation to the next.
            </p>
          </div>
        </div>
        <a href="#start" className="mt-8 inline-flex items-center justify-center w-full sm:w-auto px-8 h-14 rounded bg-wine hover:bg-winehover text-cream font-semibold text-[17px]">
          Start now{BETA_FREE ? ', free' : ''}
        </a>
      </div>
    </section>
  );
}

/** The steps, start to finish, for someone arriving for the first time. */
export function Steps() {
  const steps = [
    { t: 'Tell us where you’re starting from', d: 'New to this? Give us one name and we do the research. Already have a tree? Upload your GEDCOM file, photos and documents, and we rebuild it at once.' },
    { t: 'Check your family', d: 'If we did the research, you say Yes or No to each person we find and the tree grows. If you uploaded your own, it’s already done.' },
    { t: 'Keep the book', d: 'Every person’s stories, with pictures, maps and sources, in a family book you can read on a screen, share or print.' },
    { t: 'Choose your films', d: 'The family film, a film of one person, or the villains. Ask for one and our team gets back to you within a few business hours.' },
  ];
  return (
    <section className="bg-cream">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-10 py-12 sm:py-16">
        <h2 className="font-display font-semibold text-[34px] leading-[40px] sm:text-[46px] sm:leading-[52px] tracking-[-0.02em]">Four steps to your family’s film and book</h2>
        <ol className="mt-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {steps.map((s, i) => (
            <li key={s.t} className="rounded-lg bg-raised p-5">
              <span className="font-display font-semibold text-[34px] leading-none text-wine">{i + 1}</span>
              <h3 className="font-display font-semibold text-[21px] leading-[26px] mt-2">{s.t}</h3>
              <p className="text-[16px] leading-[24px] text-muted mt-2">{s.d}</p>
            </li>
          ))}
        </ol>
        <a href="#start" className="mt-7 inline-flex items-center justify-center w-full sm:w-auto px-8 h-14 rounded bg-wine hover:bg-winehover text-cream font-semibold text-[17px]">Start step 1</a>
      </div>
    </section>
  );
}

function PhoneSearch() {
  return (
    <div className="w-[220px] sm:w-[250px] rounded-[34px] bg-[#111] p-[7px] shadow-2xl">
      <div className="rounded-[28px] bg-ink text-cream overflow-hidden h-[430px] sm:h-[470px] flex flex-col">
        <div className="h-10 flex items-center px-4 text-[11px] text-goldlight">
          <span aria-hidden>‹</span>
          <span className="flex-1 text-center font-semibold text-cream">Harold’s family</span>
        </div>
        <div className="flex justify-center mt-2">
          <Tree width={120} empty={false} letter="H" found={7} />
        </div>
        <p className="font-display font-semibold text-[17px] leading-tight text-center px-6 mt-3">We found a general in your family</p>
        <div className="mx-6 mt-3 h-1 rounded-full bg-lilac/40 overflow-hidden">
          <div className="h-full w-[88%] bg-rose" />
        </div>
        <p className="text-[10px] text-goldlight text-center mt-1.5">Almost ready</p>
        <ul className="mt-3 mx-3 space-y-1.5 text-[10px]">
          {[
            ['A general in the family', 'Ignacio Mejía, 1814–1906'],
            ['A real portrait, about 1865', 'Mexico’s national photo archive'],
            ['A wedding in Puebla, 1894', 'Parish register, San José'],
          ].map(([t, d]) => (
            <li key={t} className="flex gap-2 items-start bg-plum rounded px-2.5 py-2">
              <span className="mt-0.5 w-3.5 h-3.5 rounded-full bg-cream text-ink flex items-center justify-center text-[8px] font-bold shrink-0">✓</span>
              <span>
                <span className="block font-semibold">{t}</span>
                <span className="block font-mono text-goldlight text-[9px]">{d}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function PhoneStory() {
  return (
    <div className="w-[230px] sm:w-[260px] rounded-[34px] bg-[#111] p-[7px] shadow-2xl">
      <div className="rounded-[28px] bg-cream text-ink overflow-hidden h-[450px] sm:h-[500px]">
        <div className="h-11 flex items-center gap-2 px-4">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#261D2D" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
          <span className="font-display font-semibold text-[14px]">Pastworthy</span>
        </div>
        <div className="mx-3 rounded bg-ink text-cream px-4 py-5">
          <p className="font-mono text-[8px] tracking-[0.18em] uppercase text-goldlight">5 generations · 1807–1942</p>
          <p className="font-display font-semibold text-[22px] leading-[1.05] mt-2">The Woodhouse Family</p>
          <p className="font-display text-[11px] text-goldlight mt-2">From the wars of Oaxaca to the railways of Puebla</p>
        </div>
        <div className="px-4 pt-4">
          <p className="font-mono text-[8px] tracking-[0.18em] uppercase text-wine">Chapter 1 · 1807–1906</p>
          <p className="font-display font-semibold text-[17px] leading-tight mt-1.5">The Poncho That Stopped a Bullet</p>
          <p className="font-display text-[11px] leading-[1.55] mt-2 text-ink/90">
            In 1858, General Ignacio Mejía was shot in the chest in front of Oaxaca Cathedral. The bullet got tangled in the thick wool of his poncho, and he walked away unhurt. He drew his sword and sent a young captain, Porfirio Díaz, to lead the last charge.
          </p>
        </div>
      </div>
    </div>
  );
}

export function HowItWorks() {
  return (
    <section id="how" className="bg-cream scroll-mt-16">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-10 py-12 sm:py-20 grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
        <div>
          <h2 className="font-display font-semibold text-[34px] leading-[40px] sm:text-[46px] sm:leading-[52px] tracking-[-0.02em]">How it works</h2>
          <ol className="mt-6 sm:mt-8 space-y-6">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="mt-1.5 w-6 h-6 rounded-full bg-wine text-cream text-[13px] font-semibold flex items-center justify-center shrink-0">{i + 1}</span>
                <span>
                  <span className="block font-display font-semibold text-[24px] leading-[30px]">{t}</span>
                  <span className="block text-[17px] leading-[24px] text-muted mt-1">{d}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        {/* Mobile: the story phone, cropped like the design. Desktop: both phones, overlapping. */}
        <div className="relative h-[440px] sm:h-[520px] overflow-hidden flex justify-center lg:block">
          <div className="hidden lg:block absolute right-[210px] top-10">
            <PhoneSearch />
          </div>
          <div className="lg:absolute lg:right-0 lg:top-0 [&>div]:!w-[300px] lg:[&>div]:!w-[260px]">
            <PhoneStory />
          </div>
        </div>
      </div>
    </section>
  );
}

/** The family book cover used beside the prices. */
export function BookCover({ title = 'The Woodhouse Family', years = '1807–1942' }: { title?: string; years?: string }) {
  return (
    <div className="relative w-[220px] sm:w-[260px] aspect-[3/4] rounded-r-md rounded-l-sm bg-wine shadow-[0_18px_40px_rgba(38,29,45,0.35)]">
      <div className="absolute inset-y-0 left-3 w-px bg-cream/35" />
      <div className="absolute inset-3 left-6 border border-cream/40 rounded-sm flex flex-col items-center justify-center text-cream text-center px-4">
        <Tree width={90} empty={false} letter="" slow={0.6} className="block [&_.gyh-tree_path]:!fill-cream [&_.gyh-tree_text]:hidden" />
        <p className="font-display font-semibold text-[22px] sm:text-[26px] leading-[1.15] mt-4">{title}</p>
        <p className="font-mono text-[12px] mt-3 text-cream/85">{years}</p>
      </div>
    </div>
  );
}

type Row = { label: string; note?: string; price: string; best?: boolean };
export const PRICE_GROUPS: { title: string; sub: string; rows: Row[] }[] = [
  {
    title: 'Biography research',
    sub: 'We search the records for each person and write their biography.',
    rows: [
      { label: `First ${FREE_PEOPLE} people`, price: 'Free' },
      { label: `${SMALL_PACK} more people`, price: price('people_20') },
      { label: `${PEOPLE_PACK} more people`, note: 'about 4¢ each', price: price('people_100'), best: true },
    ],
  },
  {
    title: 'Family films',
    sub: 'Beautiful films to share. Preview free, download if you love it.',
    rows: [
      { label: 'One person', price: price('video_person') },
      { label: 'Whole family', note: 'includes every person', price: price('video_full'), best: true },
    ],
  },
  {
    title: 'Family documents',
    sub: 'PDFs and presentations to download, print or send.',
    rows: [
      { label: 'Share with your family', note: 'a private link for WhatsApp, email or text', price: price('share') },
      { label: 'One person', price: price('doc_person') },
      { label: 'Whole family', note: 'every branch, every person', price: price('doc_full'), best: true },
    ],
  },
];

export function Prices({ cta = '/?new=1' }: { cta?: string }) {
  return (
    <section id="prices" className="bg-cream scroll-mt-16">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-10 pb-12 sm:pb-20 grid lg:grid-cols-[480px_1fr] gap-8 lg:gap-16 items-start">
        <div className="bg-raised rounded-md h-[380px] lg:h-[620px] flex items-center justify-center lg:sticky lg:top-24">
          <BookCover />
        </div>
        <div>
          <h2 className="font-display font-semibold text-[34px] leading-[40px] sm:text-[46px] sm:leading-[52px] tracking-[-0.02em]">Pricing</h2>
          {BETA_FREE ? (
            <div className="mt-3 rounded-lg bg-wine text-cream px-4 py-3">
              <p className="font-semibold text-[17px] leading-[24px]">We’re in beta, and everything is free.</p>
              <p className="text-[15px] leading-[22px] text-cream/90">No card, no charge. All we ask is your feedback. The prices below are what we plan to charge after beta. <FeedbackLink className="underline font-semibold">Give us feedback</FeedbackLink></p>
            </div>
          ) : (
            <p className="text-[17px] text-muted mt-2">Start free. Pay only for what you want. No subscription.</p>
          )}
          {PRICE_GROUPS.map((g) => (
            <div key={g.title} className="mt-8">
              <h3 className="font-display font-semibold text-[19px]">{g.title}</h3>
              <p className="text-[16px] text-muted mt-1">{g.sub}</p>
              <ul className="mt-3">
                {g.rows.map((r) => (
                  <li key={r.label} className="flex items-end justify-between gap-4 py-4 border-b border-line">
                    <span>
                      {r.best && <span className="block font-mono text-[12px] tracking-[0.25em] uppercase text-wine mb-1">Best value</span>}
                      <span className="block font-display font-semibold text-[23px] leading-[28px]">{r.label}</span>
                      {r.note && <span className="block text-[15px] text-muted mt-0.5">{r.note}</span>}
                    </span>
                    {BETA_FREE && r.price !== 'Free' ? (
                      <span className="text-right whitespace-nowrap">
                        <span className="block font-display font-semibold text-[21px] leading-[26px] text-wine">Free in beta</span>
                        <s className="block text-[14px] text-muted">{r.price} after beta</s>
                      </span>
                    ) : (
                      <span className="font-display font-semibold text-[23px] leading-[28px] whitespace-nowrap">{r.price}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <a href={cta} className="mt-8 inline-flex items-center justify-center w-full sm:w-auto px-8 h-14 rounded bg-wine hover:bg-winehover text-cream font-semibold text-[17px]">
            Start free
          </a>
        </div>
      </div>
    </section>
  );
}

export function Questions() {
  return (
    <section className="bg-raised">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-10 py-12 sm:py-20 grid lg:grid-cols-[300px_1fr] gap-6 lg:gap-20">
        <h2 className="font-display font-semibold text-[34px] leading-[40px] sm:text-[46px] sm:leading-[52px] tracking-[-0.02em]">Questions</h2>
        <div className="border-t border-line">
          {FAQ.map(([q, a], i) => (
            <details key={q} className="group border-b border-line py-5" open={i === 0}>
              <summary className="list-none cursor-pointer flex items-center justify-between gap-4 font-display font-semibold text-[19px]">
                {q}
                <span className="text-wine text-2xl leading-none shrink-0 group-open:hidden" aria-hidden>+</span>
                <span className="text-wine text-2xl leading-none shrink-0 hidden group-open:inline" aria-hidden>−</span>
              </summary>
              <p className="mt-3 text-[17px] leading-[25px] text-muted">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Landing({ composer, invited, onUpload, working, problem }: { composer: React.ReactNode; invited?: boolean } & UploadProps) {
  return (
    <div className="w-full">
      <Hero invited={invited} onUpload={onUpload} working={working} problem={problem}>{composer}</Hero>
      <Steps />
      <FilmPitch />
      <HowItWorks />
      <Prices cta="#top" />
      <Questions />
      <SiteFooter />
    </div>
  );
}
