import { type ClaimOffer, tooYoungSays } from "@orbit/contract";
import { whenOf } from "../_book/rules.ts";
import { letters } from "../_event/rules.ts";

// A claim link's page (docs/design/website/ticket/claim-*, README "Rules for the claim page"), pure so claim.test.ts runs it
// on Node. It knows the friend's first name only, and not whether the ticket was paid for.

/** What the page shows of an offer, and nothing else the API sends. */
export type Offer = {
  from: string | null;
  whole: boolean; // their whole ticket, and not a seat off it
  team: string | null;
  type: string;
  minAge: number | null;
  event: { id: string; title: string; slug: string; when: string; venue: string; address: string; photo: string | null };
};

export function offerOf(o: ClaimOffer, now: number): Offer {
  const e = o.event;
  const p = e.place;
  return {
    from: o.from,
    whole: o.whole,
    team: o.team ?? null,
    type: o.ticketType.name,
    minAge: o.minAge,
    event: { id: e.id, title: e.title, slug: e.slug, when: whenOf(e, now), venue: p?.venue ?? "Online", address: p ? p.address || [p.area, p.city].filter(Boolean).join(", ") : "", photo: e.wide ?? e.poster },
  };
}

const seat = (o: Offer) => (o.whole ? "ticket" : "seat");

/** What's offered: the title, the letters in its circle, and the line under the button. */
export function sayOf(o: Offer, signedIn: boolean): { title: string; letters: string | null; note: string } {
  const who = `${o.from ?? "your friend"}${o.team ? " and the team" : ""} will see your name.`;
  const sees = signedIn ? who[0]!.toUpperCase() + who.slice(1) : `You’ll sign in first, and ${who}`;
  return { title: o.team ? `Join ${o.team}` : `${o.from ?? "A friend"} has a ${seat(o)} for you`, letters: o.team ? letters(o.team) : o.from && letters(o.from), note: `Nothing to pay. ${sees}` };
}

/** The API's answers that end it, by its own codes. */
const NO = { yours: 409, booked: 409, runsIt: 409, onTeam: 409, tooYoung: 403, notFound: 404 } as const;
export type No = keyof typeof NO;
export const isNo = (status: number, error: string): error is No => Object.hasOwn(NO, error) && NO[error as No] === status;

/** What came of claiming it. `go`: theirs, at this link; `before`: and it was before they tapped. `no`: why not, and the ticket they have for it already, if any;
 * `unsaid`: their account has no date of birth, so it says nothing about their age. `said`: it didn't go through, and can be
 * tried again. `out`: they have to sign in first. */
export type Answer = { go: string | null; before?: true } | { no: No; mine?: string | null; unsaid?: boolean } | { said: string } | { out: true };

export type Way = { label: string; href: string } | { label: string; share: true };
/** What's in the way, in the page's words, and the way on. Their piece says whose ticket it is, but not on a link of your own. */
export function whyOf(o: Offer, a: { no: Exclude<No, "notFound">; mine?: string | null; unsaid?: boolean }): { title: string; line: string; way: Way; own?: boolean } {
  const friend = o.from ?? "Your friend";
  switch (a.no) {
    case "yours":
      return { title: "This is your own link", line: `Send it to a friend, and the ${seat(o)} is theirs.`, way: { label: "Share it", share: true }, own: true };
    case "booked":
      return { title: "Already booked", line: `You already have a ticket for this. ${friend} can still give this ${seat(o)} to someone else.`, way: { label: "See my ticket", href: a.mine ? `/t/${a.mine}` : "/account" } };
    case "runsIt":
      return { title: "You’re running this hackathon", line: "Hosts can’t join a team in their own hackathon.", way: { label: "See the event", href: `/event/${o.event.slug}` } };
    case "onTeam":
      return { title: "Already on a team", line: `To join ${o.team ?? "this one"}, leave your team in the Orbit app first.`, way: { label: "Get the app", href: "/app" } };
    default: {
      const age = o.minAge ?? 18;
      return { title: `For people ${age} and over`, line: a.unsaid ? tooYoungSays(age) : `Your account says you’re under ${age}.`, way: { label: "What else is on", href: "/explore" } };
    }
  }
}
