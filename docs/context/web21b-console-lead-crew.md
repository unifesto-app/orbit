# WEB21 part B: Console, the Event lead's and Crew's views (plan F42, B44; PM H3.1, H3.4)

Boards: LeadEvent.dc.html (Event, `role="lead"`), CrewDoor.dc.html (Event, `role="crew" tab="door"`), EventTeam.dc.html, Team.dc.html.
- Built straight after part A (`docs/context/web21-console-team.md`); nothing deploys between them.
- **No API or contract change.**
- Part A's file names (`console/src/team.ts`, `[host]/team/people.tsx`, `[host]/team/actions.ts`, `[host]/events/[id]/team/page.tsx`) come from A's plan; confirm them when building.

## What the API gives (origin/main)

- **`/me` has ids only.** `Team.eventRoles` maps eventId to "lead" or "crew", soonest first (contract/src/roles.ts:92-96; api/src/roles/access.ts:45-78). No title.
- **A lead** reads the title from `GET /events/:id` (LEAD_TOO, events/routes.ts:462).
- **Crew** can't read the event. Their only title is `DoorGuests.title` on `GET /hosts/:h/events/:id/guests` (CREW_TOO, checkin.ts:123, 185-213). It has no dates, status or slug.
- **Lead, allowed (LEAD_TOO):**
  - PATCH the event (routes.ts:577), and its pictures, tickets and acts (1065-1243);
  - stats (stats.ts:123);
  - `GET /events/:id/money`, the statement (payments/host.ts:105);
  - announce and the auto-message switches (announcements.ts:48, 99);
  - the door.
- **Lead, refused:**
  - 404: publish, cancel, copy, venue-ask, repeat, `GET /events/:id/rest`;
  - 404: `GET /hosts/:id/money`, `/hosts/:id/refund-requests`, `/hosts/:id/events`, `/hosts/:id/team`;
  - 403 adminOnly: a published event's day or hours, a new place, or any move while an Admin's venue ask is live (routes.ts:558-560).
- **Crew and Desk:** the door's reads and writes, and `GET /events/:id/announcements`.
- **Event team:** `GET /events/:id/team` gives a lead every member, and gives Crew's invites only. A lead invites and removes Crew only.
- **Seats end** 3 h after the event's end and leave `/me`. With no seat left, the host leaves `/me` too.
- **Today on main**, a lead gets through `eventOf` to the Admin's pages, and Money and Refunds read "This didn't load". B makes each page role-aware.

## Who reaches what (role is per event: one person can lead e2 and crew e1)

| Page | Admin | Lead (their event) | Crew (their event) |
| --- | --- | --- | --- |
| `/[host]` | Home | redirect to first seat | redirect to first seat |
| `/[host]/events`, `/events/new`, `/money`, `/team`, `/page-settings`, `/venue` | as today | 404 | 404 |
| `events/[id]` Overview | yes | yes, lead's money | 404 |
| `…/tickets` | yes | yes, no Refunds | 404 |
| `…/attendees`, `…/attendees/csv` | yes | yes | 404 |
| `…/door` | yes | yes | yes, alone |
| `…/messages` | yes | yes, sends | Sent only, by address |
| `…/team` | yes | Crew only | 404 |
| `…/edit` | yes | yes, limited | 404 |

- An event they have no seat on, at a host they're on: 404.
- A Desk seat reads as Crew on any event of its venue, as the API does (`eventSeatOf`). Nothing links there; Desk's nav stays Today and Inbox.

## Nav and landing

- **Admin and Desk:** unchanged (part A adds Team).
- **Lead or Crew:** one item per seat on the current host, in `/me`'s order, then Inbox. No Home.
  - A lead's item goes to `/[host]/events/[id]`; Crew's goes to `/[host]/events/[id]/door`.
  - The label is the event's title, or "Event" (lead) / "Door" (Crew) if the read failed.
  - The item is current under its href (`isActive`).
- **Titles:** `(console)/layout.tsx` reads them after `me()`, for seats on hosts where the person is lead or Crew.
  - A lead's title comes from `GET /events/:id`, Crew's from the guest read, both through `cache()`.
  - First 5 seats only. `// ponytail: one read per seat; a title in /me drops these`.
- **`/[host]` with several seats:** redirect to the first (soonest). No picker.
- **`/[host]` with no seat:** can't happen with a live `/me`. Nothing to build.
- **Old address `/events/[id]`:** a lead already redirects. Add: Crew with `eventRoles[id]` goes to that door.

## Server-side gating

`[host]/events/[id]/load.ts`: `roleOf = cache(async (host, id) => …)`, which returns admin, lead, crew, null (not theirs) or undefined (/me didn't answer).
- Every page under `events/[id]` calls it first: Overview, tickets, attendees, door, messages, team and edit.
- `null` gives `notFound()`. `undefined` gives "This didn't load. Reload to try again." A role not in the table gives `notFound()`.
- The layout's Head uses it to pick what to draw. Nothing trusts the nav.
- `attendees/csv/route.ts` keeps `GET /events/:id` as its gate (Admin and lead; Crew 404).
- Server actions stay as they are; the API refuses. Pages hide what it would refuse.
- For Crew, skip `eventOf`, which would 404. The layout's Head returns null and the page draws its own h1.

## Per tab, per role

**Header (`layout.tsx`)**
- Lead: no Back, the title, status word and Event page, **Edit event** unless cancelled, and all tabs including Team.
- Crew: none of it.

**Overview (lead)**
- Reads: stats, `GET /events/:id/money`, and the guest read (not for a draft). Not `/hosts/:id/money` or refund-requests.
- Tiles as the Admin's, with Sales from `EventMoney.salesPaise`. No "Waiting on you".
- Money: `moneyRows(m, null, sold)`, with no plan note on Orbit commission.
- Under Earned: `leadPayout(...)`, "Payout opens Mon 14 Dec · an Admin requests it". No Money link and no payout action.

**Tickets (lead):** ticket types with Add, Edit and Remove. The Refunds section and its read are left out.

**Attendees (lead):** as the Admin's, Export CSV included.

**Door**
- Lead: as the Admin's.
- Crew: h1 from `data.title` ("Door" if missing), then `<Door … shut={null}>`. No tabs and no header pills.

**Messages**
- Lead: Announce, the switches and Sent.
- Crew: the existing Sent-only branch (h1 "Messages"), gated by `roleOf`. Not linked.

**Team (lead, A's page)**
- Reads `GET /events/:id/team` only.
- Rows:
  - their own row: "Rahul Verma (you) · Event lead", no pills;
  - Crew: Remove;
  - a Crew invite: Withdraw.
- One pill: **Add Crew**. Never Add Event lead, never Confirm.
- In place of the Admins list: "Admins of Punchline can do everything on every event." (the name from `/me`, no link).

**Edit: a lead gets it, limited**
- Gate: `eventAdmin(team) || role === "lead"`.
- Back goes to the event, with `aria-label` "Back to the event".
- A lead reads tickets, acts and stats; not money, host events or places.
- `EditForm` takes `lead`, which hides:
  - the Orbit venue ask (`<Venue>`);
  - "Orbit's fee on paid tickets";
  - Cancel event;
  - the checklist and Publish. A draft says "An Admin publishes it."
- `leadProblem(e, body)` joins `saveProblem`, so Save is off, with:
  - "This event is on sale, so an Admin changes its day and hours."
  - "A new place lets holders take a full refund, so an Admin changes it."
- A move refused with 403 while a venue ask is live shows the API's line.
- Anything Admin-only added to Edit later goes behind the same prop.

## The board against the API (one line each)
- **Nav "Open Mic Night":** `/me` has no title, so it's read per seat; "Event" or "Door" on failure.
- **Crew header status and Event page:** Crew can't read the event, so h1 alone.
- **Crew Door's "opens" line:** no dates. A too-early Let in shows the API's refusal on the row.
- **Lead's commission rate note:** `EventMoney` has no plan, so it's blank.
- **Lead's "Waiting on you" and Refunds:** Admins' only, so left out.
- **Lead's Team tab Admins list:** `/hosts/:id/team` is a 404 for a lead, so one line instead.
- **Lead sees a waiting lead invite:** the API gives a lead Crew invites only.
- **Edit event for a lead:** the pill stays; inside, it is limited as above.

## Pure functions and tests

`nav.ts` / `nav.test.ts`
- `roleOn(t, eventId)`: owner or Admin, then `eventRoles[eventId]`, then Desk as crew. Tests: owner; Admin; lead on e2 and crew on e1; another event null; Desk crew; no team null.
- `eventSeats(t)` and `seatHref(hostId, seat)`. Tests: order kept; a lead goes to the event, Crew to `/door`; none gives [].
- `navFor(t, titles = {})`: a lead or Crew gets one item per seat, then Inbox.
  - Tests: replace nav.test.ts:33-37. `{e1:"crew", e2:"lead"}` gives ["Door /j1/events/e1/door", "Event /j1/events/e2", "Inbox /inbox"]; with titles, the titles.
  - Tests: a venue host with an event seat works the same; Desk with an event seat stays Today and Inbox.
- `isActive`: the lead's item is current on `/j1/events/e2/tickets`, not on `/j1/events/e1/door`.

`event.ts` / `event.test.ts`
- `moneyRows(m, plan: FeePlan | null, tickets)`, with `m` widened to the six fields it reads. Test: null gives a blank commission note and the same amounts.
- `leadPayout(m, status, now)`, one test per line:
  - "Cancelled";
  - "Nothing to pay out";
  - "Payout opens Mon 14 Dec · an Admin requests it";
  - "Payout ready · an Admin requests it".

`edit.ts` / `edit.test.ts`
- `leadProblem(e, body)`, from `changeOf`. Tests:
  - a draft's new day: null;
  - a published event's new start or end: the day line;
  - a new area or venue: the place line;
  - a fuller address: null;
  - About alone: null.

`team.ts` / `team.test.ts` (A's)
- `eventRows(team, viewer: {id, role: "admin" | "lead"})`, as a lead:
  - their own row "(you)" with no pills;
  - Crew gets Remove;
  - a Crew invite gets Withdraw;
  - no Confirm;
  - Add Event lead never shows.
- A's Admin cases stay.

## Files
- `console/src/nav.ts`, `nav.test.ts`, `event.ts`, `event.test.ts`, `edit.ts`, `edit.test.ts`, `team.ts`, `team.test.ts`.
- `(console)/layout.tsx`: titles on the account. `app/shell.tsx`: `navFor(current, a?.titles)`.
- `(console)/[host]/page.tsx`: a lead or Crew redirects to their first seat.
- `(console)/events/[id]/page.tsx`: Crew goes to the door.
- `[host]/events/[id]/`:
  - `load.ts`: `roleOf` and a cached `guestsOf`;
  - `layout.tsx`: Head by role;
  - Overview, tickets, attendees, door and messages pages: the gate and the role's reads;
  - `edit/page.tsx` and `edit/form.tsx`: the gate and `lead`;
  - `team/page.tsx`: the gate and the lead's read.
- Stale head comments: `nav.ts`, `load.ts`, `door/page.tsx`, `messages/page.tsx`, `attendees/csv/route.ts`.
- No new CSS files or dependencies. House rules as part A.

## Calls for the owner (defaults taken)
1. **Titles in the nav:** one read per seat, first 5. Or a title in `/me`, about 4 API lines.
2. **A lead gets Edit, limited.** Or no Edit for a lead.
3. **Crew's Messages** is reachable by address, not linked. Or a Messages link on the Door.
4. **Crew's Door has no "opens" line.** Or add dates and status to `DoorGuests`.
5. **Desk opens an event's Door and Sent by address**, as the API allows. Or keep a 404 for Desk.
6. **Several events, no picker:** each is a nav item, and `/[host]` opens the soonest.
