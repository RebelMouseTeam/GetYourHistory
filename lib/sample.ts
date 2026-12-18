import type { IntakeInput, Matches, Story } from './types';

// The benchmark Rocha / Woodhouse / Ainza / Mejía / Grijalva / Berry family.
// Used for demo mode (no API key) and as the shape example given to Claude.

export const SAMPLE_INPUT: IntakeInput = {
  primary: { name: 'Evangelina Woodhouse Ainsa', place: 'Mexico City & Sonora, Mexico', era: '1920s' },
  second: { name: 'Dr. Frank Dudley Berry', place: 'Milford, MA & Los Altos, CA', era: '1910s (b. 1919)' },
};

export const SAMPLE_MATCHES: Matches = {
  eraNotice: '✓ Filtered primary anchor around "1920s – 1930s" (±12 yr tolerance) across parish, civil & vital registries.',
  variants: [
    'Woodhouse Ybarrondo → Split Dual Surname (Woodhouse + Ibarrondo)',
    'Ybarrondo ↔ Basque Ibarrondo (UNAM Sanchiz Registry Match)',
    'Ainsa ↔ Ainza ↔ De Anza (1823 Hermosillo & Manila Galleon Parish Match)',
    "Wurtenbaugh → CA Death Index Mother's Maiden-Name Cross-Check",
  ],
  candidates: [
    {
      id: 'c1',
      checked: true,
      conf: '98% Match',
      title: 'Evangelina Woodhouse Ainsa (1929–1999) & Horacio Rocha',
      loc: 'Mexico City • Parents: Harold Edward Woodhouse Ybarrondo (b. 1896 Orizaba) & María de Jesús Ainsa Grijalva (b. 1902 Sonora)',
      preview:
        'Unlocks 10 generations: Francis Harold Woodhouse (1893 Puebla Railway), 3x Gt-Grandfather Gen. Ignacio Mejía (Cinco de Mayo & Minister of War), Manila-born Manuel de Ainsa & San Francisco founder Juan Bautista de Anza II.',
    },
    {
      id: 'c2',
      checked: true,
      conf: '96% Match',
      title: 'Capt. / Dr. Frank Dudley Berry (1919–2021) & Jean Berry (1923–1988)',
      loc: "Milford, MA → Tufts Medical School ('44) → WWII Fort Knox, KY → Mountain View & Los Altos, CA",
      preview:
        'Unlocks WWII Army Medical Corps service, 1st Founding Committee Chairman of El Camino Hospital (1956 12-to-1 voter landslide), and 1970 union with Rocha-Woodhouse line.',
    },
    {
      id: 'c3',
      checked: false,
      conf: '41% Homonym (Excluded)',
      title: 'E. Woodhouse (b. 1934, Yorkshire, England — No Mexican/Sonoran Link)',
      loc: 'Leeds Civil Parish Index • Unrelated British industrial branch',
      preview: 'Automatically de-selected due to zero geographic overlap with Mexico City or Sonora.',
    },
  ],
};

const FP = (f: string) => `https://commons.wikimedia.org/wiki/Special:FilePath/${f}?width=1280`;

export const SAMPLE_STORY: Story = {
  familyTitle: 'The Rocha, Woodhouse, Ainza, Mejía, Grijalva & Berry Families',
  familyLabel: 'Rocha, Woodhouse, Ainza, Mejía, Grijalva & Berry Family',
  spanBadge: '10 GENERATIONS • 3 OCEANS (1693–PRESENT)',
  subtitle: 'Across Oceans & Borders: Ten Generations Across Three Oceans (1693–Present)',
  statsLine: '14 Archival Portraits & Artifacts • 5 Custom Route Maps • 5 Historian Chapters Found',
  prologue:
    '**Prologue — Two Worlds by the Bay:** Every family carries an invisible map inside its surnames. When Oregon-born business journalist **Timothy J. Berry** married **Evangelina Rocha Woodhouse** in 1970, their path from 1970s Mexico City north to Stanford and Palo Alto Software retraced a two-hundred-year family circle back to the very San Francisco Bay her fourth-great-grand-uncle had founded in 1776.',
  chapters: [
    {
      heading:
        'Chapter I (1693–1874): The Captain Who Named Arizona, the Founder of San Francisco & the Bridegroom from Manila',
      lockedTitle: 'Chapter I (1693–1874): The Captain Who Named Arizona',
      teaser: 'Juan Bautista de Anza I, the 1776 founding of San Francisco and the Manila-born bridegroom.',
      paragraphs: [
        "In 1712, nineteen-year-old Basque apothecary's son **Juan Bautista de Anza I (1693–1740)** sailed from Hernani, Spain, to Sonora. Riding out in 1736 as Chief Justice to impound giant slabs of native silver at a ranch called *Real de Arizona*, his dispatches stamped **Arizona** permanently onto maps of North America. While his younger son **Lt. Col. Juan Bautista de Anza II** led 240 colonists overland from Tubac to **found San Francisco in 1776**, elder brother **Francisco de Anza** carried on the direct family line: on September 9, 1823, in Hermosillo, his granddaughter **María Filomena de Yslas** married **Don Manuel de Ainsa (1791–1874)**—born across the Pacific in **Manila, Philippines**. After 51 years of marriage, Manuel and Filomena died in Gold Rush San Francisco just five days apart in November 1874.",
      ],
    },
    {
      heading:
        "Chapter II (1853–1902): The Senator's Bride, the Siege of Caborca & the Smithsonian's 1,400-Lb Cosmic Anvil",
      lockedTitle: "Chapter II (1853–1902): The Senator's Bride & The Smithsonian's 1,400-Lb Meteorite",
      teaser:
        "State Sen. Henry A. Crabb, the 1857 Siege of Caborca, and the Ainsa brothers' 1,400-lb iron meteorite anvil in Washington, D.C.",
      paragraphs: [
        "In Gold Rush California, eighteen-year-old **Filomena Ainsa** married **State Senator Henry Alexander Crabb** (ally of U.S. Senator William M. Gwin). After surviving conspiracy trials following the ill-fated April 1857 Siege of Caborca against Sonoran Governor Ignacio Pesqueira, her brother **José Agustín Ainza** and brothers Santiago and Jesús María hauled a **1,400-pound ring-shaped iron meteorite**—once used upside-down as a Tucson Presidio blacksmith's anvil—three hundred miles across Sonora to donate to Smithsonian First Secretary **Joseph Henry**, sparking a 20-year naming duel with Medal of Honor Surgeon Dr. Bernard J. D. Irwin over the *Irwin–Ainsa Meteorite*.",
      ],
    },
    {
      heading:
        "Chapter III (1807–1949): The Poncho That Stopped a Bullet — Benito Juárez's Minister of War & La Cruz Blanca Neutral",
      lockedTitle: "Chapter III (1807–1949): The Poncho That Stopped a Bullet & Benito Juárez's Cabinet",
      teaser:
        "3x great-grandfather Gen. Ignacio Mejía at Cinco de Mayo, 11 years as Minister of War, and cousin Elena Arizmendi's Neutral White Cross.",
      paragraphs: [
        "Following his father **Lt. Col. Manuel Cristóbal Mejía** (who rode into Mexico City in September 1821 with Iturbide's Army of the Three Guarantees), direct 3x great-grandfather **General Ignacio Mejía (1814–1906)** survived a point-blank 1858 musket shot in Oaxaca when the lead ball tangled inside his folded wool *jorongo*, ordered young Capt. Porfirio Díaz forward, defended **Cinco de Mayo** at Puebla (1862), escaped French captivity (1864), and served eleven consecutive years as **Minister of War** under Presidents Benito Juárez and Sebastián Lerdo de Tejada. Raised in his Oaxaca home, cousin **Elena Arizmendi Mejía** founded **La Cruz Blanca Neutral** in 1911 with Francisco I. Madero and partnered with philosopher José Vasconcelos.",
      ],
    },
    {
      heading:
        'Chapter IV (1809–1942): Nottingham Viaducts, the Royal Palace of Madrid & Highland Rails of Puebla',
      lockedTitle: 'Chapter IV (1809–1942): Nottingham Viaducts, Royal Madrid & Puebla Railways',
      teaser:
        "Francis Harold Woodhouse's 1893 railway concession under Porfirio Díaz & cousin Count Ventura serving King Alfonso XIII of Spain.",
      paragraphs: [
        "Uniting two distinct British expatriate lineages (Violett/Parker and Nottingham's **Woodhouse** civil engineers) with Guanajuato central banker **Francisco Ibarrondo Violett**, great-grandfather **Francis Harold Woodhouse** wed General Mejía's granddaughter in 1893 and secured a federal railway concession across Puebla and Tlaxcala—while Guadalajara-born first cousin **Count Ventura García-Sancho e Ibarrondo** served in Spain as Mayor of Madrid, Foreign Minister, and Lord High Steward to **King Alfonso XIII**.",
      ],
    },
    {
      heading:
        'Chapter V (1919–Present): Capt. Frank D. Berry, the 20-Acre Fruit Orchard & Ten Generations United',
      lockedTitle: "Chapter V (1919–Present): Capt. Frank D. Berry & El Camino Hospital's 12-to-1 Landslide",
      teaser:
        "From WWII Fort Knox to founding Silicon Valley's community hospital on a 20-acre orchard and uniting Mexico City & Palo Alto.",
      paragraphs: [
        "Graduating from Holy Cross and **Tufts Medical School ('44)** and serving as a WWII Army Medical Corps Captain at Fort Knox, **Dr. Frank Dudley Berry (1919–2021)** chaired the first civic committee to establish **El Camino Hospital**—winning a **12-to-1 voter landslide** in 1956 on a 20-acre Mountain View orchard, pioneering intraocular lens transplants across the West Coast, retiring at 65 to care full-time for his beloved wife Jean, and living to age 101.",
      ],
    },
  ],
  map: {
    title: 'Embedded Cartographic Plate I — Basque Hernani, Manila Galleons & The 1776 San Francisco Trail',
    points: [
      { label: 'Hernani, Basque Country (1712)', lat: 43.27, lon: -1.98, color: '#2B1E38' },
      { label: 'Manila, Philippines (b. 1791)', lat: 14.6, lon: 120.98, color: '#8B2635' },
      { label: "Sonora & Tubac ('Arizona' 1736)", lat: 31.61, lon: -111.05, color: '#A67C37' },
      { label: 'San Francisco (Founded 1776)', lat: 37.77, lon: -122.42, color: '#1D5B63' },
    ],
    routes: [
      { from: 0, to: 2, color: '#2B1E38', dashed: true },
      { from: 1, to: 2, color: '#8B2635', dashed: true },
      { from: 2, to: 3, color: '#1D5B63' },
    ],
  },
  scenes: [
    { type: 'INTRO_BLACK', headline: 'This is the history of the Rocha, Woodhouse, Ainza, Mejía, Grijalva & Berry Family', sub: '10 Generations • 3 Oceans • 1693–Present' },
    {
      type: 'MAP',
      bg: '#1E293B',
      badge: 'TWO-HUNDRED-YEAR CIRCLE • 1776 & 1970',
      title: "From San Francisco's 1776 Founding to Mexico City & Palo Alto",
      story:
        'In 1970 Tim Berry wed Evangelina Rocha Woodhouse—uniting 1970s Mexico City journalism with the very San Francisco Bay her grand-uncle founded in 1776.',
      credit: 'Natural Earth GIS Route Reconstruction',
    },
    {
      type: 'IMAGE',
      bg: '#2A1B12',
      art: 'PORTRAIT',
      badge: '4X GREAT-GRAND-UNCLE • PAINTED IN 1774',
      title: 'Lt. Col. Juan Bautista de Anza II (1736–1788)',
      story:
        'His Basque father named "Arizona" during the 1736 silver strike. In 1775–76, Anza led 240 settlers 1,200 miles from Sonora to found San Francisco.',
      credit: "After Fray Orci's 1774 Oil Portrait, Palace of the Governors",
      imageUrl: FP('Portrait_of_Juan_Bautista_de_Anza_(Painted_by_Fray_Orci;_1774,_Mexico_City).jpg'),
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Portrait_of_Juan_Bautista_de_Anza_(Painted_by_Fray_Orci;_1774,_Mexico_City).jpg',
    },
    {
      type: 'IMAGE',
      bg: '#1F2421',
      art: 'PORTRAIT',
      badge: '3X GREAT-GRANDPARENTS • MANILA TO SAN FRANCISCO',
      title: 'Manuel de Ainsa (b. 1791 Manila) & Filomena de Yslas',
      story:
        "Born in Manila, Philippines, Manuel crossed the Pacific, wed De Anza's grand-niece in Sonora (1823), and died in San Francisco 5 days before his wife after 51 years together.",
      credit: 'Hermosillo Parish Register (1823) & Amura Maritime Archive',
      imageQuery: 'Manila galleon engraving',
    },
    {
      type: 'IMAGE',
      bg: '#1B2028',
      art: 'METEORITE',
      badge: '2X GREAT-GRANDFATHER • SMITHSONIAN INSTITUTION',
      title: 'José Agustín Ainza & The 1,400-Lb Cosmic Anvil (1863)',
      story:
        'After surviving the 1857 Siege of Caborca, Agustín and his brothers hauled a 1,400-lb ring meteorite across Sonora to donate to Smithsonian Secretary Joseph Henry.',
      credit: 'Smithsonian National Museum of Natural History (Irwin–Ainsa Meteorite)',
      imageQuery: 'Tucson Ring meteorite',
    },
    {
      type: 'IMAGE',
      bg: '#261C14',
      art: 'PORTRAIT',
      badge: 'DIRECT 3X GREAT-GRANDFATHER • CINCO DE MAYO HERO',
      title: 'General Ignacio Mejía (1814–1906), Minister of War',
      story:
        "In 1858 a musket ball tangled harmlessly in his folded wool poncho! He defended Cinco de Mayo, escaped French prison, and served 11 years as Benito Juárez's Minister of War.",
      credit: 'Cruces y Campa Studio Portrait, c. 1865 — INAH Fototeca Nacional',
      imageQuery: 'Ignacio Mejía general',
    },
    {
      type: 'IMAGE',
      bg: '#1F1A24',
      art: 'PORTRAIT',
      badge: 'COUSIN HEROINE & ROYAL MADRID COURTIER',
      title: 'Elena Arizmendi Mejía (1911) & Count Ventura García-Sancho',
      story:
        "Cousin Elena founded Mexico's Neutral White Cross with Pres. Madero, while Guadalajara-born cousin Ventura headed King Alfonso XIII's Royal Palace in Madrid.",
      credit: 'Colección Leopoldo Aguado (1916) & Royal Madrid Archive',
      imageQuery: 'Elena Arizmendi',
    },
    {
      type: 'IMAGE',
      bg: '#16262E',
      art: 'PORTRAIT',
      badge: 'GENERATION 2 • SILICON VALLEY PIONEER (1919–2021)',
      title: 'Capt. / Dr. Frank Dudley Berry & El Camino Hospital',
      story:
        'WWII Army physician at Fort Knox who chaired the first committee founding El Camino Hospital—winning a 12-to-1 voter landslide on a 20-acre Mountain View fruit orchard.',
      credit: "Tufts Medical School ('44) & El Camino Hospital Archive",
      imageQuery: 'El Camino Hospital Mountain View',
    },
  ],
  pedigreeTitle: 'Appendix A — Ten-Generation Ancestral Pedigree & Notable Historical Circles (1693–Present)',
  pedigree: [
    { gens: 'Generations 8–10 (1693–1788)', names: 'Capt. Juan Bautista de Anza I & II', note: "Hernani, Basque Country → Sonora & Tubac. Named 'Arizona' (1736); Grand-Uncle founded San Francisco (1776).", color: 'teal' },
    { gens: 'Generations 6–7 (1791–1876)', names: 'Gen. Ignacio Mejía & Manuel de Ainsa', note: 'Cinco de Mayo Hero & 11-yr Minister of War to Benito Juárez; Manila-born Ainsa wed into De Anza line in Sonora (1823).', color: 'crimson' },
    { gens: 'Generation 5 (1844–1909)', names: 'Woodhouse, Ibarrondo & Agustín Ainza', note: 'Nottingham engineers; Guanajuato Banco Nacional; 1,400-lb Smithsonian Meteorite; Cousin Count Ventura in Royal Madrid.', color: 'gold' },
    { gens: 'Generations 3–4 (1858–1949)', names: 'F. H. Woodhouse & Elena Arizmendi Mejía', note: '1893 Puebla–Tlaxcala railway concession under Porfirio Díaz; Cousin Elena founded La Cruz Blanca Neutral (1911).', color: 'plum' },
    { gens: 'Generation 2 (1919–2021)', names: 'Capt. / Dr. Frank D. Berry & Rocha-Woodhouse', note: "Tufts MD '44, WWII Fort Knox, 1st Chair founding El Camino Hospital (12-to-1 landslide), lived to 101.", color: 'teal' },
    { gens: 'Generation 1 (1970–Present)', names: 'Tim Berry & Evangelina Rocha Woodhouse', note: "1970s Mexico City business journalism → Stanford MBA ('81) & founder of Palo Alto Software by San Francisco Bay.", color: 'featured' },
  ],
  sources: [
    { title: 'Juan Bautista de Anza — Wikipedia', url: 'https://en.wikipedia.org/wiki/Juan_Bautista_de_Anza' },
    { title: 'Ignacio Mejía — Wikipedia (es)', url: 'https://es.wikipedia.org/wiki/Ignacio_Mej%C3%ADa' },
    { title: 'Tucson meteorite — Wikipedia', url: 'https://en.wikipedia.org/wiki/Tucson_meteorite' },
    { title: 'Elena Arizmendi Mejía — Wikipedia', url: 'https://en.wikipedia.org/wiki/Elena_Arizmendi_Mej%C3%ADa' },
    { title: 'El Camino Hospital — Wikipedia', url: 'https://en.wikipedia.org/wiki/El_Camino_Hospital' },
  ],
};
