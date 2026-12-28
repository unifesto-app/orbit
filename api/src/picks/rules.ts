import { categories, MAX_PICKS } from "@orbit/contract";

// For you this week's rules (Recommendations flow, APP20) as pure functions: what each event scores for one person, why it's
// there, and the order. routes.ts reads the rows. Never used: gender, age beyond 21+, follower or love totals, a host's
// size, or anything paid.

const DAY = 86_400_000;
const IST = 330 * 60_000;

// Points out of 100. ponytail: in code, not the flow's settings row; a change is a deploy either way.
export const WEIGHTS = { love: 35, host: 25, category: 15, area: 20, people: 15, time: 15, budget: 10, soon: 5 } as const;
const SCORED_KM = 25;
const ENOUGH = 3; // bookings before Time and Budget say anything
const NEW_KM = 10;
const CATCH_ALL = "events"; // "You go to events" says nothing

export type Named = { id: string; name: string };
/** An event that may show. `km`: null online, with no map point, or when only a city is known. `acts`: public, live ones. */
export type Candidate = {
  id: string; hostId: string; hostName: string; category: string | null; startsAt: number; km: number | null; pricePaise: number | null; soldOut: boolean;
  acts: Named[]; people: Named[];
};
/** What one person did, since they last started again. `at`: when they did it. */
export type Profile = {
  // Tickets and slots. `pricePaise`: a ticket's (null for a slot or a claimed seat); `claimed`: a friend booked it.
  bookings: { hostId: string; category: string | null; at: number; startsAt: number; pricePaise: number | null; claimed: boolean }[];
  saves: { category: string | null; at: number }[];
  loves: { hostId: string; category: string | null; at: number; acts: string[]; people: string[] }[];
  follows: string[];
  interests: string[];
  notForMe: { hostId: string; category: string | null }[];
  co: { from: string; to: string; share: number }[];
};
export const NEW = "New to you";
export type Kind = "follow" | "loved" | "booked" | "category" | "people" | "time" | "area" | "new";
export type Picked = { id: string; why: string | null; kind: Kind | null; fresh: boolean };

/** What an action is worth now: all of it for 90 days, then evenly down to nothing at a year. */
export const fade = (ageMs: number) => Math.min(1, Math.max(0, (365 - ageMs / DAY) / 275));

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "Friday evening", in India. */
export const bucketOf = (ms: number) => {
  const d = new Date(ms + IST);
  const h = d.getUTCHours();
  return `${DAYS[d.getUTCDay()]} ${h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"}`;
};

export const hostKey = (id: string) => `h:${id}`;
export const categoryKey = (slug: string) => `c:${slug}`;
/** What they booked in the last year, as co_bookings names it. */
export const keysOf = (p: Profile, now: number) =>
  new Set(p.bookings.filter((b) => fade(now - b.at) > 0).flatMap((b) => [hostKey(b.hostId), ...(b.category ? [categoryKey(b.category)] : [])]));

const label = (slug: string | null) => (slug === CATCH_ALL ? undefined : categories.find((c) => c.slug === slug)?.label.toLowerCase());

type Says = { points: number; kind: Kind; why: string | null };

/** Scores one event for this person: its points, the strongest signal that has a reason, and whether it's one for a push
 * (`fits`): something they loved, booked, go to or like, or people like them. Never a follow, which has its own push. */
export function scorer(p: Profile, now: number) {
  const worth = (rows: { at: number }[]) => rows.reduce((n, r) => n + fade(now - r.at), 0);
  const recent = p.bookings.filter((b) => fade(now - b.at) > 0);
  const own = recent.filter((b) => !b.claimed);
  const keys = keysOf(p, now);
  const budget = budgetOf(p, now);

  const love = (c: Candidate): Says[] => {
    const out: Says[] = [];
    for (const h of [{ id: c.hostId, name: c.hostName }, ...c.acts]) {
      if (p.follows.includes(h.id)) out.push({ points: WEIGHTS.love, kind: "follow", why: `You follow ${h.name}` });
      for (const l of p.loves)
        if (l.hostId === h.id) out.push({ points: WEIGHTS.love * fade(now - l.at), kind: "loved", why: `You loved ${h.name}’s event` });
        else if (l.acts.includes(h.id)) out.push({ points: WEIGHTS.love * fade(now - l.at), kind: "loved", why: `You loved an event with ${h.name}` });
    }
    for (const who of c.people)
      for (const l of p.loves) if (l.people.includes(who.id)) out.push({ points: WEIGHTS.love * fade(now - l.at), kind: "loved", why: `You loved an event with ${who.name}` });
    // Each Not for me takes off what one save adds.
    const host = worth(own.filter((b) => b.hostId === c.hostId)) - p.notForMe.filter((x) => x.hostId === c.hostId).length;
    out.push({ points: WEIGHTS.host * clamp(host), kind: "booked", why: `You’ve booked with ${c.hostName}` });
    const inKind = <R extends { category: string | null }>(rows: R[]) => rows.filter((r) => r.category === c.category);
    const kind = worth(inKind(p.bookings)) + worth(inKind(p.saves)) + worth(inKind(p.loves)) - inKind(p.notForMe).length;
    const name = label(c.category);
    out.push({
      points: WEIGHTS.category * (c.category && p.interests.includes(c.category) ? 1 : clamp(kind)),
      kind: "category",
      why: name ? `You ${inKind(recent).length ? "go to" : "like"} ${name}` : null,
    });
    return out;
  };

  // The host's match, or the category's when the host has none. On a tie, the one a reason can name.
  const people = (c: Candidate): Says => {
    const best = (to: string) => p.co.filter((r) => r.to === to && keys.has(r.from)).sort((a, b) => b.share - a.share || a.from.localeCompare(b.from))[0];
    const m = best(hostKey(c.hostId)) ?? (c.category ? best(categoryKey(c.category)) : undefined);
    const name = m?.from.startsWith("c:") ? label(m.from.slice(2)) : undefined;
    return { points: WEIGHTS.people * Math.min(1, 2 * (m?.share ?? 0)), kind: "people", why: name ? `Popular with people who go to ${name}` : null };
  };

  const area = (c: Candidate): Says => ({
    points: c.km === null ? WEIGHTS.area / 2 : WEIGHTS.area * clamp(1 - c.km / SCORED_KM),
    kind: "area",
    why: c.km === null || c.km >= 10 ? null : c.km < 1 ? "Under 1 km from you" : `${Math.round(c.km)} km from you`,
  });

  const time = (c: Candidate): Says => {
    const bucket = bucketOf(c.startsAt);
    const n = recent.length < ENOUGH ? 0 : recent.filter((b) => bucketOf(b.startsAt) === bucket).length;
    return { points: n && WEIGHTS.time * Math.min(1, (2 * n) / recent.length), kind: "time", why: n >= 2 ? `Fits your ${bucket}s` : null };
  };

  const price = (c: Candidate) =>
    budget === null || c.pricePaise === null ? 0 : c.pricePaise <= budget ? WEIGHTS.budget : WEIGHTS.budget * (budget / c.pricePaise);

  return (c: Candidate): { points: number; why: string | null; kind: Kind | null; fits: boolean } => {
    const loves = love(c);
    const like = people(c);
    const rest = [area(c), like, time(c)];
    const points = Math.max(...loves.map((l) => l.points)) + rest.reduce((n, s) => n + s.points, 0) + price(c) + WEIGHTS.soon * clamp(1 - (c.startsAt - now) / (7 * DAY));
    // Strongest first; the sort keeps the order above on a tie.
    const top = [...loves, ...rest].sort((a, b) => b.points - a.points).find((s) => s.why && s.points > 0);
    return { points, why: top?.why ?? null, kind: top?.kind ?? null, fits: [...loves, like].some((s) => s.points > 0 && s.kind !== "follow") };
  };
}
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** The most they've paid for a seat in the last year (0: only free ones), or null until 3 bookings, one of them a ticket. */
export function budgetOf(p: Profile, now: number): number | null {
  const recent = p.bookings.filter((b) => fade(now - b.at) > 0);
  const paid = recent.flatMap((b) => (b.pricePaise === null ? [] : [b.pricePaise]));
  return recent.length < ENOUGH || !paid.length ? null : Math.max(...paid);
}

/**
 * Whether an event can be "New to you": with seats, close by, within budget, by nobody they follow, loved or booked, and
 * of a kind they haven't booked, saved, loved or picked in a year (with every kind tried, the host is enough).
 * `point`: whether where they are is known, not only the city.
 */
export function newTo(p: Profile, now: number, point: boolean) {
  const budget = budgetOf(p, now);
  const lately = [...p.bookings, ...p.saves, ...p.loves].filter((x) => fade(now - x.at) > 0);
  const tried = new Set([...lately.map((x) => x.category), ...p.interests]);
  const triedAll = categories.every((k) => tried.has(k.slug));
  const known = new Set([...p.bookings, ...p.loves].map((x) => x.hostId).concat(p.follows));
  return (c: Candidate) =>
    !c.soldOut &&
    ![c.hostId, ...c.acts.map((a) => a.id)].some((id) => known.has(id)) &&
    (triedAll || !tried.has(c.category)) &&
    (!point || (c.km !== null && c.km <= NEW_KM)) &&
    (budget === null || (c.pricePaise !== null && c.pricePaise <= budget));
}

const PUSH_TOP = 5;
/**
 * The daily near-you push (event-pushes.ts): the best of the events that `may` be sent, if it's among this person's top 5 of
 * `list` and fits them; else nothing. Sold out goes after everything with seats, as in the list below.
 */
export const forPush = (list: readonly Candidate[], p: Profile, now: number, may: ReadonlySet<string>): Candidate | null => {
  const score = scorer(p, now);
  return (
    list
      .map((c) => ({ c, ...score(c) }))
      .sort((a, b) => Number(a.c.soldOut) - Number(b.c.soldOut) || b.points - a.points || sooner(a.c, b.c))
      .slice(0, PUSH_TOP)
      .find((x) => x.fits && !x.c.soldOut && may.has(x.c.id))?.c ?? null
  );
};
const sooner = (a: Candidate, b: Candidate) => a.startsAt - b.startsAt || (a.id < b.id ? -1 : 1);

/**
 * The list, at most MAX_PICKS: best first, sold out after everything with seats, and in the first 10 at most 2 a host and 3
 * a category while anything else is left. Every fifth card is kept for something new to them (`newTo`), the soonest.
 */
export function rank(list: readonly Candidate[], p: Profile, now: number, point: boolean): Picked[] {
  const score = scorer(p, now);
  let left = list.map((c) => ({ c, ...score(c) })).sort((a, b) => b.points - a.points || sooner(a.c, b.c));
  const isNew = newTo(p, now, point);

  const out: Picked[] = [];
  const top: Candidate[] = [];
  while (left.length && out.length < MAX_PICKS) {
    const n = out.length + 1;
    const open = left.filter((x) => !x.c.soldOut);
    const pool = open.length ? open : left;
    const fits = pool.filter(({ c }) => n > 10 || (top.filter((t) => t.hostId === c.hostId).length < 2 && top.filter((t) => t.category === c.category).length < 3));
    const fresh = n % 5 ? undefined : fits.filter((x) => isNew(x.c)).sort((a, b) => sooner(a.c, b.c))[0];
    const next = fresh ?? fits[0] ?? pool[0]!;
    out.push(fresh ? { id: next.c.id, why: NEW, kind: "new", fresh: true } : { id: next.c.id, why: next.why, kind: next.kind, fresh: false });
    if (n <= 10) top.push(next.c);
    left = left.filter((x) => x !== next);
  }
  return out;
}
