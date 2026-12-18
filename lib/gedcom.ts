// Minimal GEDCOM 5.5 / 5.5.1 / 7 reader: individuals (INDI) and families (FAM).
// Handles CONC/CONT continuation, BOM, CRLF and unknown tags (ignored).

export interface GedEvent {
  date?: string;
  place?: string;
}

export interface GedIndividual {
  xref: string; // "@I12@"
  name: string; // "Ruth /Miller/"
  given?: string;
  surname?: string;
  married?: string; // _MARNM or a second NAME with TYPE married
  sex?: 'M' | 'F' | 'U';
  birth?: GedEvent;
  death?: GedEvent;
  burial?: GedEvent;
  occupation?: string;
  notes: string[];
  sources: string[]; // titles or URLs
  facts: { type: string; date?: string; place?: string; value?: string }[];
}

export interface GedFamily {
  xref: string;
  husb?: string;
  wife?: string;
  children: string[];
  marriage?: GedEvent;
}

export interface GedFile {
  individuals: GedIndividual[];
  families: GedFamily[];
  source?: string; // e.g. "Ancestry.com Family Trees"
}

interface Line {
  level: number;
  xref?: string;
  tag: string;
  value: string;
  children: Line[];
}

function lines(text: string): Line[] {
  const roots: Line[] = [];
  const stack: Line[] = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const m = raw.match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?:\s(.*))?$/);
    if (!m) continue;
    const ln: Line = { level: Number(m[1]), xref: m[2], tag: m[3].toUpperCase(), value: m[4] ?? '', children: [] };
    if (ln.tag === 'CONC' || ln.tag === 'CONT') {
      const parent = stack[ln.level - 1];
      if (parent) parent.value += (ln.tag === 'CONT' ? '\n' : '') + ln.value;
      continue;
    }
    stack.length = ln.level;
    if (ln.level === 0) roots.push(ln);
    else stack[ln.level - 1]?.children.push(ln);
    stack[ln.level] = ln;
  }
  return roots;
}

const kid = (l: Line, tag: string) => l.children.find((c) => c.tag === tag);
const kids = (l: Line, tag: string) => l.children.filter((c) => c.tag === tag);
const ev = (l?: Line): GedEvent | undefined => {
  if (!l) return undefined;
  const date = kid(l, 'DATE')?.value.trim();
  const place = kid(l, 'PLAC')?.value.trim();
  return date || place ? { date, place } : undefined;
};

const FACTS: Record<string, string> = {
  BAPM: 'Baptism', CHR: 'Christening', MARR: 'Marriage', IMMI: 'Immigration', EMIG: 'Emigration', NATU: 'Naturalization',
  RESI: 'Residence', CENS: 'Census', MILI: 'Military', _MILT: 'Military', EDUC: 'Education', RELI: 'Religion', GRAD: 'Graduation',
  RETI: 'Retirement', PROB: 'Probate', WILL: 'Will', EVEN: 'Event',
};

export function parseGedcom(text: string): GedFile {
  const roots = lines(text);
  const sourceTitles = new Map<string, string>();
  for (const r of roots) if (r.tag === 'SOUR' && r.xref) sourceTitles.set(r.xref, kid(r, 'TITL')?.value || kid(r, 'ABBR')?.value || '');
  const head = roots.find((r) => r.tag === 'HEAD');
  const out: GedFile = { individuals: [], families: [], source: head ? kid(head, 'SOUR')?.value : undefined };

  for (const r of roots) {
    if (r.tag === 'INDI' && r.xref) {
      const names = kids(r, 'NAME');
      const primary = names[0];
      const married = names.find((n) => /married/i.test(kid(n, 'TYPE')?.value || ''))?.value || kid(r, '_MARNM')?.value || (primary ? kid(primary, '_MARNM')?.value : undefined);
      const sex = kid(r, 'SEX')?.value.trim().toUpperCase();
      const srcs = new Set<string>();
      const collectSources = (l: Line) => {
        for (const s of kids(l, 'SOUR')) {
          const t = s.value.startsWith('@') ? sourceTitles.get(s.value) || '' : s.value;
          const page = kid(s, 'PAGE')?.value;
          const url = (kid(s, 'WWW') || kid(s, '_LINK'))?.value;
          const label = url || [t, page].filter(Boolean).join(', ');
          if (label) srcs.add(label.slice(0, 300));
        }
        l.children.forEach(collectSources);
      };
      collectSources(r);
      const facts: GedIndividual['facts'] = [];
      for (const c of r.children) {
        const type = FACTS[c.tag];
        if (!type) continue;
        const e = ev(c);
        facts.push({ type: kid(c, 'TYPE')?.value || type, date: e?.date, place: e?.place, value: c.value || undefined });
      }
      out.individuals.push({
        xref: r.xref,
        name: primary?.value || '',
        given: primary ? kid(primary, 'GIVN')?.value : undefined,
        surname: primary ? kid(primary, 'SURN')?.value : undefined,
        married,
        sex: sex === 'M' || sex === 'F' ? sex : 'U',
        birth: ev(kid(r, 'BIRT')) || ev(kid(r, 'CHR')) || ev(kid(r, 'BAPM')),
        death: ev(kid(r, 'DEAT')),
        burial: ev(kid(r, 'BURI')),
        occupation: kid(r, 'OCCU')?.value || undefined,
        notes: kids(r, 'NOTE').map((n) => n.value).filter((v) => v && !v.startsWith('@')).slice(0, 10),
        sources: [...srcs].slice(0, 20),
        facts: facts.slice(0, 40),
      });
    }
    if (r.tag === 'FAM' && r.xref) {
      out.families.push({
        xref: r.xref,
        husb: kid(r, 'HUSB')?.value,
        wife: kid(r, 'WIFE')?.value,
        children: kids(r, 'CHIL').map((c) => c.value),
        marriage: ev(kid(r, 'MARR')),
      });
    }
  }
  return out;
}
