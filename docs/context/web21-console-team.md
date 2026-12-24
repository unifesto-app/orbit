# WEB21: Console, Team, and what each role sees (plan F42, B44; PM H3.1, H3.4)

Boards: Team.dc.html, VenueTeam.dc.html (Team with `host="venue"`), EventTeam.dc.html (Event with `tab="team"`), LeadEvent.dc.html (Event with `role="lead"`), CrewDoor.dc.html (Event with `role="crew" tab="door"`). Every team route exists in `api/src/roles/routes.ts`. **No API or contract change.** API1/B11 is not built, so the slice splits in two.

## (A) builds now, (B) waits on API1

| Board part | Lands in |
| --- | --- |
| Team: Admins, invites, Confirm, Remove, Withdraw, Add | A |
| VenueTeam: the same plus Desk and the Admin / Desk choice | A |
| Team: Event teams rows | A |
| Team: Who does what | A, Event lead and Crew lines corrected |
| EventTeam: On this event, Add Crew, Admins of the host | A (Admins only) |
| Nav: Team for any Admin | A |
| LeadEvent: nav of event title + Inbox, no Back, tabs, money with "an Admin requests it", Team tab without lead controls | B |
| CrewDoor: the Door alone, no tabs | B |
| Who does what: the board's Event lead and Crew lines | B |

**After (A), an Event lead or Crew sees:** nav Home and Inbox, as today (`nav.test.ts:33–37`). Home gains one line (below). `/[host]/team`, `/[host]/events` and `/[host]/money` are Page not found for them and are not linked. Desk is unchanged (Today, B48).

## What's there today

- **Nav** (`console/src/nav.ts:42–52`): Admin of an event host gets Home, Events, Money, Host page, Inbox; a venue Admin Today, Host page, Inbox; everyone else Home or Today and Inbox. No Team.
- **`/[host]`** (`[host]/page.tsx:20–35`): a lead or Crew sees a bare h1 "Home".
- **Home's Tonight** already reads `/events/:id/team` per event (`[host]/home.tsx:105`): the precedent for one read per event.
- **Accept** and its refusals, `reviewAccount` included, are the Inbox's `acceptInvite` (WEB23a). Leave is on Account (`account.ts:24`).
- **Event Partner** ships Admins and invites only (`host/src/app/(launch)/team.tsx`, `host/src/launch/hostTab.ts:21–35`, `team.ts:11–25`). It has no event teams, but its `teamLine` words them.

## Who sees it

- Team: any Admin, event host or venue (`anyAdmin`). Desk may read members through the API but the board gives Desk Today alone, so Page not found.
- Event teams section: an event host's Admins (`eventAdmin`).
- Event Team tab: Admins in (A). `GET /events/:id/team` already answers a lead (routes.ts:431–433), but the page around it 404s for them.

## Calls made here (the board against the API)

- **"Admin since Mon 2 Nov", "Desk since Tue 1 Dec".** Members are `{ id, userId, name, role, owner }` (routes.ts:195–197), no date. The line is "Owner", "Admin" or "Desk", as Event Partner.
- **Order.** The API sorts by `addedAt` descending. Shown: you, the owner, the rest, then invites (hostTab.ts:25).
- **Desk is `role: "crew"`** in members and invites (routes.ts:245, a crew seat with no event). It is sent as `role: "desk"` (`InviteAdmin`, contract/src/roles.ts:112). 400 `notVenue` off a venue.
- **Invite name.** The API gives `contact` in full to Admins. Shown through `showPhone` (`account.ts:8`).
- **Confirm is the adder's alone** (`confirmSeatRule`, rules.ts:124–130; anyone else gets 404). Not drawn. For another Admin the line reads "Accepted by Neha Joshi · Dev Kapoor confirms" (the adder's name from members by `addedBy`; "the Admin who invited them" if gone), with Withdraw only.
- **`acceptedBy` null** reads "someone" (hostTab.ts:31).
- **An accepted invite still lapses at 14 days** (`expired` ignores `acceptedAt`, rules.ts:113). Lapsed invites never come back from the API (`waiting`, routes.ts:201). A late Confirm says the API's "That invite lapsed after 14 days. Send a new one."
- **Withdraw then invite the same address the same day** is refused: one a day per address (routes.ts:237), "Too many tries today. Try again tomorrow." Shown as is.
- **The owner and you.** No Remove on the owner's row (403 `owner`, routes.ts:378) or your own (403 `self`, "To step down, leave the team instead."). Any Admin removes any other Admin, the one who invited them included.
- **A demo account** is refused on Accept only (routes.ts:286), which the Inbox shows. Inviting its address answers "Invite sent" like any other. Nothing to build here.
- **"Crew · on the front door since 7:25 PM"**: no such data. "Crew".
- **"Event lead · runs this event and its money"**: false today. "Event lead".
- **"Arjun Das · Crew · hasn't accepted, ends in 2 days" + Send again.** No name before Accept and no resend route. The row is the contact, "Crew · Invited 2 days ago · 12 days left", and Withdraw.
- **"Change Event lead".** No swap route; a second lead is 409 `hasLead` (routes.ts:473–474). Remove (or Withdraw) on the lead's row, then the pill **Add Event lead**, shown only when no lead is started or waiting.
- **An Admin or Desk of the host** can't be added to an event (409 `onTeam`, routes.ts:467–468). The API's message shows.
- **A closed door.** Three hours after the end the API answers an empty team and refuses invites (routes.ts:434, 464). The tab says "Check-in for this event has closed, and its team with it." with no Add pills. Cancelled: "This event is cancelled."
- **Who does what, Event lead.** Board: "One event: edit it, its tickets, refunds and money". Today a lead can only add and remove Crew (`events/routes.ts:198–199` is Admin only). Corrected: "One event: adds and removes its Crew".
- **Who does what, Crew.** Board: "One event's door: scan, walk-ins and Pay now. No money." The door asks `teamOf` (`checkin.ts:121`), which an event seat doesn't pass. Corrected: "One event's door. Opens to them with the next update." (call 1).
- **Overview's "Arjun hasn't accepted the Crew invite · Send again"** is WEB17's. With no resend, it should link to the Team tab.

## Reads (server, on open, in parallel)

- **`/[host]/team`**: `me()`, `GET /hosts/:id/team`. For an event host also `GET /hosts/:id/events`, then `GET /events/:id/team` for each of the first 20 upcoming events. ponytail: one read per event; a host-level route when hosts pass 20 upcoming.
- **`/[host]/events/[id]/team`**: `me()`, `GET /events/:id/team`, `GET /hosts/:id/team`. The title and `endsAt` come from WEB17's layout (`GET /events/:id`).

A failed team read shows "This didn't load. Reload to try again." (`role="alert"`). A failed event-team read leaves that row with its title and Open. No polling.

## Team: `/[host]/team`

h1 **Team**, with the glass pill **Add an Admin** (venue: **Add someone**).

**Add** (open on the pill): on a venue a `role="radiogroup"` "As" of Admin / Desk; the field "Their phone or email" (placeholder "+91 98765 43210 or name@example.com"); the note; **Send invite** ("Sending…") and **Cancel**.
- Admin note: "Once they accept, you confirm it's them, and then they're an Admin. The invite lasts 14 days."
- Desk note: "Desk starts as soon as they accept. The invite lasts 14 days."
- Sent: "Invite sent." (`role="status"`), and the page reads again.
- Refused, in the API's words: `invalid`, `abroad`, `invited`, `onTeam`, `tooMany`, `hostClosed`, `notVenue`.

**Admins**: a circle of initials (a dashed ring for an invite), the name, the line, the pills.

| Row | Line | Pills |
| --- | --- | --- |
| You | "Sana Rao (you)" · Owner or Admin | none |
| Owner | Owner | none |
| Admin | Admin | Remove |
| Invite, not accepted | "Invited 2 days ago · 12 days left" | Withdraw |
| Invite, accepted, yours | "Accepted by Neha Joshi · confirm it's them" | Confirm, Withdraw |
| Invite, accepted, another's | "Accepted by Neha Joshi · Dev Kapoor confirms" | Withdraw |

- Remove asks on the row: "They stop being an Admin." **Remove** / **Cancel**. Done: "Dev Kapoor is off the team. They've been told."
- Withdraw asks "Withdraw this invite?" Done: "Invite withdrawn."
- Confirm is one click. Done: "Neha Joshi is an Admin now."

**Desk** (venue only): the same rows; "Desk"; "They stop being on the Desk."; "Ravi Kumar is off the Desk."

**Event teams** (event host only): one row per upcoming event: its title (a link), its day and time (`when`, home.ts:42), the team line, and **Open** or **Add people**, all to `/[host]/events/[id]/team`. The line is Event Partner's `teamLine`: "Rahul Verma leads · 1 Crew · 1 invited", or a grey "No team yet". With no upcoming event the section is left out.

**Who does what** (aside; under the lists at 390): role at 500, what it does in grey.
- Admin: "Everything here, the bank account too"
- Desk (venue): "The counter: check in, walk-ins, blocks and no-shows. No money, prices or settings."
- Event lead and Crew (event host): the corrected lines above.

## Event Team tab: `/[host]/events/[id]/team`

**On this event**: the lead first, then Crew, then invites. Lines: "Event lead", "Crew", "Crew · Invited today · 14 days left", "Event lead · Accepted by Rahul Verma · confirm it's them". Pills as on Team.
- Remove asks "They come off this event." Done: "Meera Iyer is off this event. They've been told."
- Pills under the list: **Add Crew**, and **Add Event lead** when there is none. Each opens the same form.
- Crew note: "Crew starts as soon as they accept. The invite lasts 14 days."
- Lead note: "Once they accept, you confirm it's them, and then they lead this event. The invite lasts 14 days."
- Refused, in the API's words: `onTeam`, `invited`, `hasLead`, `eventOver`, `eventCancelled`, `tooMany`, `hostClosed`.

**Admins of Punchline**: name and "Owner · you", "Owner", "Admin · you" or "Admin". Then "Admins can do everything on every event. Change them on Team." (a link).

If WEB17 hasn't merged, the page carries its own Back to Team and h1 "Team", and joins the tab row when it does.

## A lead's or Crew's Home in (A): `/[host]`

Under the h1, one grey line from `seatLine(t)`: "You're the Event lead on an event here. Its pages aren't in the Console yet. Invites and messages are in Inbox." ("Crew on 2 events" by count).

## What runs, and what can't be undone

| Action | Call | Body | Undone by |
| --- | --- | --- | --- |
| Send invite | POST /hosts/:id/team → 201 | `{ to, role?: "desk" }` | Withdraw; the invite has gone out |
| Confirm | POST /hosts/:id/team/:seat/confirm | none | Remove |
| Remove, Withdraw | DELETE /hosts/:id/team/:seat → 204 | none | **nothing**; a new invite. Removal ends their event seats too and tells them: asked once on the row |
| Add Crew, Add Event lead | POST /events/:id/team → 201 | `{ to, role }` | Withdraw |
| Confirm a lead | POST /events/:id/team/:seat/confirm | none | Remove |
| Remove, Withdraw on an event | DELETE /events/:id/team/:seat → 204 | none | **nothing**; a new invite |

## Writes ("use server", `[host]/team/actions.ts`)

`invite(host, to, role)`, `confirmSeat(host, seat)`, `endSeat(host, seat)`, `inviteToEvent(host, event, to, role)`, `confirmEventSeat(host, event, seat)`, `endEventSeat(host, event, seat)`. Every id passes `isUuid`; `to` is trimmed, 1 to 254 long; the role is one of the set. Each revalidates its page and returns `{ ok: true } | { ok: false, message }` with the API's message. One write at a time. A 404 (gone meanwhile) reads again and shows the message.

## Files

- new `console/src/team.ts`, `team.test.ts`: `inviteLine` and `teamLine` (ported from host/src/launch/team.ts), `adminRows`, `deskRows`, `eventRows`, `eventTeams`, `who(kind)`, `seatLine`, `toOf`.
- new `console/src/app/(console)/[host]/team/page.tsx`, `people.tsx` (client: the rows with ask-once and the add form, used by both pages), `actions.ts`, `team.module.css`.
- new `console/src/app/(console)/[host]/events/[id]/team/page.tsx`.
- `console/src/nav.ts`: Team at `/${hostId}/team` for `anyAdmin`, before Host page; the header comment.
- `console/src/app/(console)/[host]/page.tsx`: the lead's and Crew's line.

House rules as WEB22 to WEB24: `--orbit-*` only, figures through `Figs`, open sections, no eyebrow, glass pills, 390 wide, the label tied to the field, each row pill named for its person (`aria-label` "Remove Dev Kapoor").

## Tests (`team.test.ts`; `nav.test.ts` changes)

- `navFor`: event Admin gets Home, Events, Money, Team, Host page, Inbox; venue Admin Today, Team, Host page, Inbox; Desk, lead and Crew get no Team.
- `adminRows`: you first with no pills; the owner none; another Admin Remove; an accepted invite gives Confirm to its adder alone and "<adder> confirms" to others; `acceptedBy` null reads "someone".
- `deskRows`: `crew` members and invites land under Desk, `admin` ones never.
- `inviteLine`: today, yesterday, 2 days ago across the India midnight; never 15 days left.
- `teamLine`: lead, Crew and invited counts; "No team yet".
- `eventRows`: Add Event lead shows only with no lead started or waiting.
- `who`: a venue gets Admin and Desk; an event host Admin, Event lead, Crew.
- `seatLine`: lead, Crew, one event and two.
- `toOf`: blank and 255 characters refused.

## Done

Types, the Console tests, lint and build pass. In the browser on a production build against a local API with seeded data, at 1440 and 390:
- An Admin invites by phone and by email, and the row shows.
- The invitee accepts in the Inbox, the adder sees Confirm, another Admin doesn't; Confirm makes them an Admin.
- Remove and Withdraw each ask once; the owner's and your own rows have no Remove.
- A venue adds a Desk, who is in on Accept.
- An event gets a lead (confirm) and Crew (in on Accept); a second lead is refused in the API's words; an ended event says its team has closed.
- A lead and a Crew sign in: Home and Inbox only, the line on Home, and `/team` and `/events` are Page not found.

## Calls for the owner (defaults taken unless told otherwise)

1. **Event seats before API1.** An invited lead or Crew can't open the event or the door until API1. Default: ship them now with the corrected Who does what lines. Or hold the Event teams section and Team tab until API1.
2. **A lead's Crew page now.** The API already lets a lead add and remove Crew. Default: wait for API1, so their first page is the whole event. API1 must also give the event's title to a lead (`/me` has ids only) for the board's nav item.
3. **"since" dates** need `startedAt` on team members: one API line. Default: left out.
4. **Send again.** Default: Withdraw only. A resend route would also need to pass the one-a-day cap per address.
5. **A lead's or Crew's Home** until (B). Default: the one line above. Or send them straight to Inbox.
6. **Event teams** lists up to 20 upcoming events, one read each; drafts and past are reached from their own Team tab. Default: as said.

### Critical Files for Implementation
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/api/src/roles/routes.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/api/src/roles/rules.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/nav.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/host/src/launch/hostTab.ts
- /Users/abhinavtej/Startups/orbit/docs/context/artifacts/console-canvas/indigo/project/Team.dc.html

## Amendments, 25 Dec (API1 #440 is on main)

API1 opens an event to its lead (the event, tickets, acts, pictures, messages, door, stats and statement; never publish, cancel, copy, a venue's ask, payouts, the bank or the fee plan) and its door to Crew (`api/src/roles/rules.ts:155-160`). Part B, the lead's and Crew's pages, is the next PR, built straight after this one; nothing deploys between them. So:

1. **Who does what (event host)**, the board's lines held to what the API lets in:
   - Event lead: "One event: edit it, its tickets, messages and door. Reads its money."
   - Crew: "One event's door: scan and check in. No money."
2. **No interim Home line** for a lead or Crew (`seatLine` and the `[host]/page.tsx` change are dropped). Part B gives them their event.
3. **Owner calls 1, 2 and 5 are settled** by API1: event seats ship now, and B follows.
4. **The Event Team tab is Admins only in A.** B opens it to the lead, who adds and removes Crew only (`eventInviteRule`, `managesSeat`, rules.ts:162-170): no Add Event lead, no pills on the lead's own row or on an Admin's.
5. Call 3 stands: members still carry no `startedAt`, so no "since" dates.
