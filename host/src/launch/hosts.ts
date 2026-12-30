// Which hosts Event Partner can show (plan F31, L2): the account's Admin seats from GET /me, and the one the tabs open.
// Pure, so it's tested under node; the kept pick and the hooks are in host.ts.
import type { Me, TeamEvent } from '@orbit/contract';
import { markOf } from '@orbit/mobile/mark';

export type Host = { id: string; name: string; initials: string; bg: string; fg: string };

export const adminHosts = (me: Pick<Me, 'teams'>): Host[] =>
  me.teams.filter((t) => t.admin).map((t) => ({ id: t.hostId, name: t.name, ...markOf({ id: t.hostId, name: t.name }) }));

// A draft has no page: its host's Admin sent to it goes on to its editor. A lead's stays, where they land.
export const toEditor = (me: Pick<Me, 'teams'>, e: Pick<TeamEvent, 'status' | 'hostId'>) => e.status === 'draft' && adminHosts(me).some((h) => h.id === e.hostId);

// The one picked, else the only one; null with none, or with several and no pick that's still theirs (the picker asks).
export const chosen = (hosts: readonly Host[], picked: string | null) => hosts.find((h) => h.id === picked) ?? (hosts.length === 1 ? hosts[0]! : null);

// An Event lead's and Crew's seats (B10, EVENT13): from `eventRoles`, on hosts the account isn't an Admin of (an Admin
// sees all of a host's events anyway). Leads first, then in /me's own order: the API lists seats soonest event first,
// cancelled last. A seat that ended with its event's door is already gone from /me.
export type EventSeat = { hostId: string; eventId: string; role: 'lead' | 'crew' };
export const eventSeats = (me: Pick<Me, 'teams'>): EventSeat[] =>
  me.teams
    .filter((t) => !t.admin)
    .flatMap((t) => Object.entries(t.eventRoles ?? {}).map(([eventId, role]) => ({ hostId: t.hostId, eventId, role })))
    .sort((a, b) => Number(a.role === 'crew') - Number(b.role === 'crew'));

// The events they lead: a push about one opens it (notices.ts).
export const ledEvents = (me: Pick<Me, 'teams'>) => eventSeats(me).flatMap((s) => (s.role === 'lead' ? [s.eventId] : []));

// One event's door, for Crew: the scanner with its host (the door's path) and event; the title comes from the door.
export const doorOf = (s: Pick<EventSeat, 'hostId' | 'eventId'>) => ({ pathname: '/scan' as const, params: { hostId: s.hostId, eventId: s.eventId } });

// Crew and nothing more (leads sort first): the Door is their whole app, with Account on it.
export const crewOnly = (me: Pick<Me, 'teams'>) => !adminHosts(me).length && eventSeats(me)[0]?.role === 'crew';

// The doors someone who is more than Crew reaches from Account, since they land elsewhere: one per host they're Crew on,
// for its soonest event.
export const crewDoors = (me: Pick<Me, 'teams'>) =>
  crewOnly(me)
    ? []
    : me.teams.flatMap((t) => {
        const seat = eventSeats({ teams: [t] }).find((s) => s.role === 'crew');
        return seat ? [{ ...seat, name: t.name }] : [];
      });

/**
 * Where a signed-in person lands in Event Partner: an Admin on Events (the picker first with several and none picked);
 * else an Event lead on their event's page; else Crew on the Scan alone; else welcome.
 * With several seats, the first (a lead's first; /me lists them soonest first). ponytail: no picker; add one if people
 * work several events at once.
 */
export function landing(me: Pick<Me, 'teams'>, picked: string | null) {
  const hosts = adminHosts(me);
  if (hosts.length) return { pathname: chosen(hosts, picked) ? ('/events' as const) : ('/pick' as const) };
  const seat = eventSeats(me)[0];
  if (seat?.role === 'lead') return { pathname: '/event/[id]' as const, params: { id: seat.eventId } };
  if (seat) return doorOf(seat);
  return { pathname: '/welcome' as const };
}
