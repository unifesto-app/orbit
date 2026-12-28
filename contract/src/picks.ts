import { z } from "zod";
import type { EventCard, HostCard } from "./events.ts";

// For you this week (APP20; Orbit flows: Recommendations, all defaults accepted 17 Nov 2026): the order of the events near
// someone in the next 7 days, each with one reason, worked out from what they did on Orbit. In the app only, signed in,
// with some history and Don't personalise off; everything else on Orbit runs soonest first. Off until PICKS is on
// (api/src/server.ts): every route below then answers 404 but POST /me/picks, which says `on: false`.

// POST /me/picks: where the person is, as /public/discover takes it, in the body so no log holds it. Never stored.
export const PicksWhere = z
  .object({ lat: z.number().min(6).max(37.5).optional(), lng: z.number().min(68).max(97.5).optional(), city: z.string().trim().min(1).max(80).optional() })
  .refine((b) => (b.lat === undefined) === (b.lng === undefined));
export type PicksWhere = z.infer<typeof PicksWhere>;

export const MAX_PICKS = 20;
/** Fewer events than this near them this week and nothing is ranked (Discover decision 4). */
export const MIN_PICKS = 4;

// `why`: the one reason, true and naming an act, host, place, time or category; null when nothing stands out. `fresh`: the
// card kept for something new to them.
export type EventPick = { event: EventCard; why: string | null; fresh: boolean };
// `ranked` false: no history, Don't personalise, or too few events; `picks` is then empty and the app lists soonest first.
// `hidden`: what Not for me and Hide this host keep out of For you this week in every mode, every date of a series named.
export type Picks = { on: boolean; ranked: boolean; picks: EventPick[]; hidden: { events: string[]; hosts: string[] } };

// POST /me/picks/opened {eventId}: a pick was tapped. 204 whatever it finds.
export const PickOpened = z.object({ eventId: z.uuid() });

// PUT and DELETE /me/picks/events/:id (Not for me; its whole series) and /me/picks/hosts/:id (Hide this host). Idempotent, 204.
// GET /me/picks/settings, and PUT {personalise}, which answers it too. POST /me/picks/reset: 204; what they did before it
// stops counting, but not the hosts they follow or the kinds they picked.
export const SetPicks = z.object({ personalise: z.boolean() });
export type PicksSettings = { personalise: boolean; hosts: HostCard[] }; // `hosts`: the hidden ones, latest first
