// Careers (Careers3, Opening3, Applicant3; Galaxy's /careers, /careers/[id] and /careers/new), pure for Node's tests
// (careers.test.ts). Bodies, limits and words are Galaxy's (galaxy/src/app/(console)/careers) and the API's
// (api/src/careers.ts, contract/src/careers.ts). Applicants' email, phone and résumé are personal: they stay on these
// screens, never in Search's Recent, a log or a push. The stats, the applications list and each résumé write an audit
// row, so they're read on opening and on a pull only. An opening and its applications, read once, are held here, so an
// applicant opened from the list (no API read of its own) and the list share them.
import {
  APPLICATION_STATUSES,
  type ApplicationAdmin,
  type ApplicationStatus,
  type CareersStats,
  type Opening,
  OPENING_KINDS,
  OPENING_STATUSES,
  type OpeningAdmin,
  type OpeningKind,
  type OpeningStatus,
} from '@orbit/contract';

import { mergePage, type PageIn, type Paged } from './lists.ts';
import { dayLabel } from './inbox.ts';
import { stamp } from './reports.ts';
import type { Tone } from './status.ts';

const n = (v: number) => v.toLocaleString('en-IN');

// ---------- Careers ----------

/** The four numbers under the title (Careers3). Visit to apply: applied of careers visitors (Galaxy's "From visit to
 * application"), the last 30 days. */
export function careersFacts(t: CareersStats): { key: string; value: string }[] {
  return [
    { key: 'Applications', value: n(t.total) },
    { key: 'Today', value: n(t.today) },
    { key: 'This week', value: n(t.week) },
    { key: 'Visit to apply', value: t.visitors ? `${((t.funnel.applied / t.visitors) * 100).toFixed(1)}%` : '–' },
  ];
}

/** Applications a day: the last 14 of the API's 30 (the board's bars), and their sum. */
export function dayBars(t: CareersStats) {
  const days = t.days.slice(-14);
  return { days, sum: n(days.reduce((a, d) => a + d.count, 0)) };
}

/** An opening's row: "Hyderabad · 48 applied", and "6 new" while any wait, else its status. */
export function openingRow(o: OpeningAdmin): { title: string; sub: string; tag: { text: string; tone: Tone } } {
  return {
    title: o.title,
    sub: `${o.place} · ${n(o.applications)} applied`,
    tag: o.fresh > 0 ? { text: `${n(o.fresh)} new`, tone: 'act' } : { text: OPENING_STATUSES[o.status], tone: 'plain' },
  };
}

// ---------- An opening's applications ----------

const FLOW = Object.keys(APPLICATION_STATUSES) as ApplicationStatus[];
const SHUT: ApplicationStatus[] = ['rejected', 'hired'];
export const STATUS_OPTIONS = FLOW.map((s) => ({ key: s, label: APPLICATION_STATUSES[s] }));

/** A chip per status, New first. Counts on the open ones: New's is the API's own; the others only once every page is
 * read (a count of part of the list would be wrong). */
export function appChips(o: OpeningAdmin, a: Paged<ApplicationAdmin> | null) {
  const all = !!a && a.items.length >= (a.total ?? a.items.length);
  return FLOW.map((s) => ({
    key: s,
    label: APPLICATION_STATUSES[s],
    ...(SHUT.includes(s) ? {} : s === 'new' ? { count: o.fresh } : all ? { count: a.items.filter((x) => x.status === s).length } : {}),
  }));
}

/** An applicant's row: the day they applied (Opening3). */
export const appRow = (a: ApplicationAdmin, now: number) => ({ title: a.name, sub: dayLabel(a.createdAt, now) });

/** The status after this one along the pipeline, for the bar's Move to; none from Rejected or Hired. */
export function nextStatus(s: ApplicationStatus): ApplicationStatus | null {
  if (SHUT.includes(s)) return null;
  return FLOW[FLOW.indexOf(s) + 1] === 'rejected' ? 'hired' : FLOW[FLOW.indexOf(s) + 1]!;
}

/** Only a web link opens (the API takes http(s) only; this holds if that changes). */
export const webLink = (url: string | undefined) => (url && /^https?:\/\//i.test(url) ? url : null);

/** An applicant's lines, as Applicant3 draws them. Work is Galaxy's second link. */
export function applicantLines(a: ApplicationAdmin, now: number) {
  return {
    status: APPLICATION_STATUSES[a.status],
    applied: stamp(a.createdAt, now),
    email: a.email,
    phone: a.phone ?? null,
    linkedin: webLink(a.linkedin),
    work: webLink(a.link),
    note: a.note ?? null,
  };
}

/** The résumé's API path, and its file name as the API's content-disposition has it (what Galaxy's download saves):
 * the name in lowercase ASCII, dashes between, or "resume". */
export const resumePath = (id: string) => `/galaxy/applications/${encodeURIComponent(id)}/resume`;
export function resumeName(name: string) {
  const who = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'resume';
  return `${who}-resume.pdf`;
}

// Galaxy's confirms (form.tsx): a second tap, no reason (the API takes none).
export const DELETE_APPLICATION = (name: string) => `Delete ${name}’s application and résumé for good? Do this when they ask.`;
export const DELETE_OPENING = 'Delete this opening for good? Its link stops working.';
export const CANT_DELETE = 'People have applied, so this opening can’t be deleted. Set it to Closed to take it off the site.';

// ---------- The opening form ----------

export const TITLE_MAX = 80;
export const TEAM_MAX = 40;
export const PLACE_MAX = 60;
export const PAY_MAX = 60;
export const ABOUT_MAX = 4000;
const LINES_MAX = 12;
const LINE_MAX = 200;
export const KIND_OPTIONS = (Object.keys(OPENING_KINDS) as OpeningKind[]).map((k) => ({ key: k, label: OPENING_KINDS[k] }));
export const OPENING_STATUS_OPTIONS = (Object.keys(OPENING_STATUSES) as OpeningStatus[]).map((k) => ({ key: k, label: OPENING_STATUSES[k] }));

/** What the form holds: Galaxy's fields, the two lists one a line. */
export type Draft = { title: string; team: string; place: string; kind: OpeningKind; pay: string; about: string; does: string; needs: string; status: OpeningStatus };

export const draftOf = (o?: Opening | null): Draft => ({
  title: o?.title ?? '',
  team: o?.team ?? '',
  place: o?.place ?? '',
  kind: o?.kind ?? 'full',
  pay: o?.pay ?? '',
  about: o?.about ?? '',
  does: o?.does.join('\n') ?? '',
  needs: o?.needs.join('\n') ?? '',
  status: o?.status ?? 'draft',
});

/** Save stays off until the fields Galaxy marks required hold something. */
export const draftReady = (d: Draft) => [d.title, d.team, d.place, d.about].every((v) => v.trim() !== '');

// One line each in a list box; blank lines dropped (actions.ts lines).
const lines = (v: string) =>
  v
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** POST /galaxy/openings and PUT /galaxy/openings/:id: the whole opening, as Galaxy's saveOpening builds it, or the
 * lists' refusal in its words. */
export function openingBody(d: Draft): { body: Opening } | { error: string } {
  const pay = d.pay.trim();
  const body: Opening = {
    title: d.title,
    team: d.team,
    place: d.place,
    kind: d.kind in OPENING_KINDS ? d.kind : 'full',
    ...(pay ? { pay } : {}),
    about: d.about.replace(/\r\n/g, '\n'),
    does: lines(d.does),
    needs: lines(d.needs),
    status: d.status in OPENING_STATUSES ? d.status : 'draft',
  };
  for (const [name, list] of [['What you’ll do', body.does], ['What we’re looking for', body.needs]] as const) {
    if (list.length > LINES_MAX) return { error: `${name}: 12 lines at most.` };
    const long = list.findIndex((l) => l.length > LINE_MAX);
    if (long >= 0) return { error: `${name}, line ${long + 1}: 200 characters at most.` };
  }
  return { body };
}

/** The opening as saved, from the body sent and the time the API answers (PUT's { at }); the API trims the text. */
export const afterSave = (o: OpeningAdmin, body: Opening, at: string): OpeningAdmin => {
  const { pay: _, ...rest } = o;
  return { ...rest, ...trimmed(body), updatedAt: at };
};
/** A new opening, from the body sent and POST's { id, slug }, to show in the list until the next read. */
export const made = (body: Opening, r: { id: string; slug: string }, at: string): OpeningAdmin => ({ ...trimmed(body), id: r.id, slug: r.slug, createdAt: at, updatedAt: at, applications: 0, fresh: 0 });
const trimmed = (b: Opening): Opening => ({ ...b, title: b.title.trim(), team: b.team.trim(), place: b.place.trim(), about: b.about.trim() });

// ---------- Held between the screens ----------

export type Held = { list: OpeningAdmin[] | null; opening: OpeningAdmin | null; apps: Paged<ApplicationAdmin> | null };
let held: Held = { list: null, opening: null, apps: null };
const heard = new Set<() => void>();
export const careers = {
  get: () => held,
  set(patch: Partial<Held>) {
    held = { ...held, ...patch };
    for (const f of heard) f();
  },
  /** On sign-out (session.ts): the applicants go with the account. */
  reset() {
    careers.set({ list: null, opening: null, apps: null });
  },
  listen(f: () => void) {
    heard.add(f);
    return () => void heard.delete(f);
  },
};

/** A page of applications laid onto the held list, for this opening (another opening's starts again). */
export const withPage = (h: Held, openingId: string, p: PageIn<ApplicationAdmin>) => mergePage(h.apps, openingId, p);

/** After a status saved: the row, the opening's count of New and the list's row. */
export function afterStatus(h: Held, id: string, status: ApplicationStatus): Partial<Held> {
  const was = h.apps?.items.find((x) => x.id === id);
  if (!h.apps || !was || was.status === status) return {};
  const fresh = (status === 'new' ? 1 : 0) - (was.status === 'new' ? 1 : 0);
  const opening = h.opening && { ...h.opening, fresh: Math.max(0, h.opening.fresh + fresh) };
  return {
    apps: { ...h.apps, items: h.apps.items.map((x) => (x.id === id ? { ...x, status } : x)) },
    opening,
    list: h.list && opening ? h.list.map((o) => (o.id === opening.id ? opening : o)) : h.list,
  };
}

const APPS_PAGE = 50; // the API's page size (api/src/http.ts PAGE_SIZE)

/** After an application is deleted: gone from the list, and from the opening's counts. */
export function afterDelete(h: Held, id: string): Partial<Held> {
  const was = h.apps?.items.find((x) => x.id === id);
  if (!h.apps || !was) return {};
  const opening = h.opening && { ...h.opening, applications: Math.max(0, h.opening.applications - 1), fresh: Math.max(0, h.opening.fresh - (was.status === 'new' ? 1 : 0)) };
  const items = h.apps.items.filter((x) => x.id !== id);
  return {
    // With pages still to read, rows have moved up into the pages read: More must read the page holding the first row
    // not shown (row `items.length`, page floor(n / 50) + 1), so `page` is the one before it. mergePage drops the
    // repeats; under 50 rows left it's page 1 again, which holds every row shown.
    apps: { ...h.apps, items, page: h.apps.next ? Math.floor(items.length / APPS_PAGE) : h.apps.page, total: h.apps.total === undefined ? undefined : Math.max(0, h.apps.total - 1) },
    opening,
    list: h.list && opening ? h.list.map((o) => (o.id === opening.id ? opening : o)) : h.list,
  };
}

/** An opening saved or made: in the list (first when new) and as the opening shown. */
export function afterOpening(h: Held, o: OpeningAdmin): Partial<Held> {
  const has = h.list?.some((x) => x.id === o.id);
  return { opening: h.opening?.id === o.id ? o : h.opening, list: h.list && (has ? h.list.map((x) => (x.id === o.id ? o : x)) : [o, ...h.list]) };
}

/** An opening deleted: out of the list and no longer shown. */
export const afterOpeningGone = (h: Held, id: string): Partial<Held> => ({
  list: h.list && h.list.filter((o) => o.id !== id),
  ...(h.opening?.id === id ? { opening: null, apps: null } : {}),
});
