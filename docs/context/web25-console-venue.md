# WEB25: Console for venue hosts: Today, Venue, Desk (plan F42, B48; PM H8.6, H8.7; Takes 5, 10)

A venue's Today (VenueToday.dc.html; DeskToday.dc.html is the same board at `role="desk"`) and Venue (VenueSetup.dc.html). Boards: docs/context/artifacts/console-canvas/indigo/project (main checkout). Every route exists (api/src/slots/routes.ts; contract/src/slots.ts, events.ts). **No API or contract change**, at the price of the lines corrected below. Play Partner ships both screens (host/src/app/(station)/today.tsx, venue.tsx, walkin.tsx, setup.tsx; rules in host/src/station/day.ts, venue.ts, counter.ts); its words and rules are used where the board is silent. VenueTeam.dc.html is WEB21's.

## What's there today (WEB14, WEB22, WEB23a)

- **Today's address** is `/<hostId>`, not `/today`: `homeLabel` (nav.ts:29) already names it Today for a venue Admin and a Desk, and `[host]/page.tsx:22` draws the h1 alone for them. **Filled in here**; F42's `[host]/today/page.tsx` is not made.
- **Nav** (`navFor`, nav.ts:43): venue Admin → Today, Host page, Inbox; Desk → Today, Inbox (nav.test.ts:30–31). **Venue** is added for a venue Admin, after Today. Money stays out (F42 B48: no take); Team is WEB21.
- **Venue page**: nothing. **New**, at `/<hostId>/venue`.

## Who sees it

- **Today**: a venue's Admin (owner too) and its Desk. The API's rule is `seatOn` (routes.ts:136): a seat on a host of kind venue. Desk reads the day with no money in it.
- **Venue**: a venue's Admin only. A Desk, or an Admin of an event host, gets Page not found (the page checks `seatOf` and kind from `me()`; GET /venues/:hostId 404s for Desk anyway, routes.ts:284).
- Desk's board differs from the Admin's in the nav alone.

## Calls made here (the board against the API)

**Today**
- **Bars per named unit.** Board: rows "Pitch 1", "Pitch 2", and "booked pitch 2". A claim holds a station and a count, never a unit (`SlotClaim`, contract/src/slots.ts:146; day.ts:3). Corrected: one bar per kind, a column per step (60 min for pitches and courts, 30 for gaming), each column the kind's count as stacked cells: booked, walk-in, blocked, free. Two pitches still draw two rows of cells, without names. Over 16 of a kind, each column splits by share (today.tsx:329). Words: "booked a pitch", "2 PCs", or the kind's name for one booked whole (`what`, words.ts).
- **Free counts** come from the API's `free` list (routes.ts:391); the split of what's taken from the claims covering the step (a live hold counts as booked; refunded and released take nothing).
- **Search.** Board: "Find a booking by name or code". The day read has no codes (live.ts:9). Corrected: placeholder and label "Find a booking by name"; it filters today's bookings in the browser.
- **Next up** as the board: every booking starting within two hours and not yet ended, checked-in and released ones included, plus live holds. Play Partner's "kept this visit" set isn't needed.
- **State words.** Board: "Check-in opens 6:45 PM", "Late, 15 minutes", "Checked in 5:55 PM", "Released". Not drawn, from Play Partner (`due`, day.ts:210): "Check-in open", "2 of 4 in", "Paying, 7 min left", "Holding, 7 min left". "Checked in just now" isn't kept: the row shows the time.
- **+ and Block** have no drawn form. An open row under the kind's head, as Venue's inline Edit, with Play Partner's fields (walkin.tsx).
- **Walk-in cash.** "They pay · ₹1,200 in cash" is the API's amount (GET …/walk-ins/price, routes.ts:420), which Desk may read; it goes back with the POST, and a changed price is refused with the new one (routes.ts:448).
- **"Walk-ins now" for Desk**: shown; the board's "no money" for Desk is about prices and Money, and the one cash amount is the API's rule (F42 B3).
- **Block** is 1 to 14 whole hours from the current step, cut at closing (`NewBlock`, routes.ts:493). Play Partner offers 1, 2, 3 hours. Added: **Till closing**, shown when closing is 14 hours away or less.
- **No Unblock.** DELETE …/blocks/:claimId exists (routes.ts:531); the board and Play Partner (counter.ts:5) draw none (call 4).
- **Live numbers.** The board implies now (the amber line, "free now", "15 minutes ago") and draws no refresh. No polling: see Reads.

**Venue**
- **Every save sends the whole venue.** PUT /venues/:hostId replaces all nine fields; left out, `cutoffMinutes` falls to 120, `logsWalkIns` to false and `placeId` to null (contract/src/slots.ts:29–33, routes.ts:259). Since API21 the cut-off decides a player's cancel (api/src/payments/routes.ts:476). `saveVenue` reads GET first and PUTs what it read with the one edit on top, as Play Partner's `putFor` (venue.ts:256). Address, area, map pin and desk phone aren't on the board: read and sent back untouched.
- **Hours** as `type="time"`. The API takes whole hours, a close up to 6 AM the next day (`Hours`, slots.ts:10). Corrected: two selects a day, Opens (12 AM to 11 PM) and Closes (the hours after it, "midnight", "1 AM next day" … "6 AM next day"), and Closed. Seven rows as drawn; F42's "hours grouped by matching days" is dropped (nothing on the board groups them).
- **No Save drawn** for Hours or Rules. One **Save** pill under each section, shown when something changed (Play Partner: Save only when something changed).
- **Off-peak from / until** as `type="time"`: whole hours (`OffPeak`, slots.ts:37). Hour selects. An empty Off-peak price sends `offPeak: null` and hides the three fields' effect.
- **Price** `min="1"`: the contract takes ₹1 and up, or 0 for a free slot. As Play Partner, a kind needs a price ("Its price an hour, in rupees."); no free kinds from the Console.
- **Add a kind** has no form. The edit form plus Play Partner's two extra rows (setup.tsx:204): Kind (Gaming / Sports) and "One is called" (`unit`, set once). Gaming also gets Co-op price and Games, on Add and Edit; the board's sample is a pitch, which has neither (routes.ts:303).
- **Archived kinds** aren't drawn: a row each under the list, "5-a-side football · archived", **Restore** (PATCH `archived: false`).
- **"Players can cancel"** options 1, 3, 6, 24 hours. The contract default is 120 minutes, which none of them is, so a new venue would show no choice. Corrected: Play Partner's set (setup.tsx:297): 1, 2, 4, 12, 24 hours, in the board's words ("Up to 2 hours before"); a stored value outside the set is added as its own option. Under it: "They get the price back; the buyer fee is kept."
- **Refunds.** No route lets a venue cancel or refund a booking. A venue can only release a no-show (15 minutes after the start, no refund, routes.ts:578). The player cancels before the cut-off (payments/routes.ts:442); HQ refunds any payment (api/src/payments/galaxy.ts:339). Under the select: "After that, only Orbit can refund a booking." The Console offers no refund. Wrong today, outside this slice: Play Partner setup.tsx:305, the player's 409 at payments/routes.ts:491, and the API's `inTheWay` line "Cancel and refund them first" (routes.ts:224–233) (call 1).
- **`inTheWay` (409)** on fewer of a kind, Archive or shorter hours: the API's message is shown, then "Only Orbit can refund a booking."
- **"For a one-off closure, block the day on Today."** A block runs at most 14 hours from now. Corrected: "To close early today, block time on Today."
- **"We log walk-ins"** is stored and gates nothing: walk-ins count against what players can book whatever it says (no reader in api/src beyond the day read, routes.ts:399). The switch stays; its sub-line is dropped (call 9).
- **"New prices are for new bookings"** is true (a claim keeps what it paid).
- **At your venue** is included: drawn with no "later" mark, Q7 answered "built" on 9 Dec, routes at routes.ts:727, 752, 778, 802. "both pitches" can't be worked out: the units' names, joined ("Pitch 1, Pitch 2", `VenueEventAsk.units`). The host's `note` shows under the line when there is one. Decline takes an optional reason the board doesn't draw: none sent (call 6). **Let go** on a held event isn't drawn, but the API's refusals send Admins to it ("Let it go in Events first.", routes.ts:339, 539) and no app has it: included (call 5). Those messages say "Events"; the section is "At your venue".
- **"Venue page ↗"**: the Host page's own link, `https://heyorbit.in/h/<slug>` in a new tab (page-settings/form.tsx:98); the slug from GET /hosts/:id. Hidden when that read fails.
- **Not set up** (404 `noVenue`, routes.ts:44). The Console can't make a venue (address and map pin aren't on any board). Admin: "Set up this venue in Orbit Play Partner first: its place, desk phone and hours." Desk: "This venue isn't set up yet." Both pages; `call`, not `read`, so it isn't Page not found. Any other 404 is.

## Reads (server, on open; each page starts from `me()`)

- **Today**: GET /venues/:hostId/day → `VenueDay`. `now` is the server's clock at the read; the browser keeps no clock of its own.
- **Venue** (in parallel): GET /venues/:hostId → `VenueSettings`; GET /venues/:hostId/events → `VenueEventAsk[]`; GET /hosts/:hostId (the slug).
- **Fresh numbers, no polling**: every write revalidates the page; coming back to the tab reads again (one `visibilitychange` listener calling `router.refresh()`); the header's grey line ends "· As of 6:14 PM" with a quiet **Refresh** pill (call 3).
- Failing: the h1 and "This didn't load. Reload to try again." (`role="alert"`). On Venue the asks failing costs that section alone.

## Today: `/<hostId>` (VenueToday.dc.html)

Header: h1 "Today"; grey line through `Figs` "Fri 11 Dec · open 6 AM to midnight · As of 6:14 PM" ("Closed today", "opens 6 AM", "closed at midnight" by `opening.state`); Refresh; the search box (label tied, `type="search"`).

**The nudge** (the first booking 15 minutes past its start with nobody in, while open, not waited on): an amber dot (`--orbit-warn`), "Rahul hasn't come", "Rahul Verma booked a pitch from 6 PM, 15 minutes ago. Release it and it's free again; Rahul is told, with no refund." **Wait** (hides it for this visit) and **Release**. `role="status"`.

**The day** (left; under Next up at 390). Legend: Booked, Walk-in, Blocked, Free (words beside each swatch). One bordered card a kind, as drawn (the one carded graph):
- Name; under it "1 of 2 pitches free now", or for one of a kind "Free now" / "In use now"; shut: "2 pitches".
- "Walk-ins now", **−** (`aria-label` "Free a pitch early"; off at 0), the count, **+** ("Add a walk-in on 5-a-side football"), **Block**. All off while shut.
- The bar: `role="img"` with a label saying now's tallies ("5-a-side football now: 1 booked, 1 free"); past columns at 0.45; the amber now line while open; ticks every 3 hours from opening.
- **+** opens a row: How many (when the kind has more than one; 1 to what's free now), For (1, 2, 3 hours, `role="radiogroup"`), Time "6 to 7 PM" (the price read's `end`), They pay "₹1,200 in cash", **Add 1 walk-in**, Not now. **Block** opens: How many, For (1, 2, 3 hours, Till closing), Why (Maintenance, Private party, Closed), **Block 1 pitch**, Not now.

**Next up** (right), aside "Next two hours": name; "5-a-side football · 6 to 8 PM"; a dot and the state word (lilac filled: in; lilac ring: not yet; amber: late; grey: released; the word always there); **Check in** when check-in is open and not everyone is in. Empty: "Nobody's due in the next two hours." / "That's the day done." / "Nothing booked yet". While searching: aside "Today", every booking today matching the name; none → "No booking by that name today."

No kinds: "Nothing to rent out yet." with **Add a kind** → Venue for an Admin; for Desk "An Admin adds what you rent out in Venue."

## Venue: `/<hostId>/venue` (VenueSetup.dc.html)

h1 "Venue"; **Venue page** (glass pill, new tab).

**What you rent out**, aside "New prices are for new bookings". A row a kind: name; "2 pitches · ₹1,200 an hour · ₹900 on weekdays, 6 AM to 4 PM"; **Edit**. One row open at a time:
- Name (max 60); How many pitches (1 to 200); Price an hour, ₹; Off-peak price, ₹ (placeholder "Same price all day"); Off-peak from; Off-peak until; "Off-peak on weekdays only"; gaming: Co-op price, ₹ (optional), Games (max 300).
- Grey line: "Orbit sets the rest: 1-hour slots, each pitch booked whole." / "… 30-minute slots, one PC each."
- **Save** (off until something changed and it parses), **Not now**, **Archive** → "Archive? Click again" for 3 seconds.
- Checks, in Play Partner's words (venue.ts:101): "Give it a name.", "Say what one is called, like PC or pitch.", "Its price an hour, in rupees.", "The off-peak price in rupees.", "Off-peak is cheaper than the price an hour.", "Off-peak hours sit inside your opening, before midnight."
- **Add a kind** opens the same form blank, with Kind and One is called. Refused at 50 kinds with the API's line.

**Hours**: seven rows, Monday first (the API's week is Sunday first); Opens, "to", Closes, Closed. "To close early today, block time on Today." **Save**. A late close running into the next day's opening is the contract's own line (slots.ts:20).

**Rules**: Players can cancel (select) with its two grey lines; We log walk-ins (checkbox). **Save**.

**At your venue** (hidden with no asks and nothing held):
- An ask: "Gachibowli Runners asked to hold Sunday Run Club here"; "Sun 20 Dec, 6 to 8 AM · Pitch 1, Pitch 2"; the note; **Decline** → "Decline? Click again"; **Accept**.
- Held: "Weekend League"; "Sat 19 Dec, 4 to 10 PM · by Goal Diggers FC"; **Let go** (quiet) → "Let go? Click again".

Refusals show the API's message by the control (`role="alert"`, `--orbit-warn`): `hostClosed`, `inTheWay`, `eventHold`, `tooMany`, `noRoom`, `priceChanged` (the form then shows the new amount), `nothingToFree`, `tooEarly`, `here`, `notOpen`, `early`, `ended`, `refunded`, `released`, `started`, `taken`, `notAsked`, `notHeld`, `invalid`.

## What runs, and what can't be undone

| Action | Call | Body | Undone by |
| --- | --- | --- | --- |
| Check in | POST /venues/:h/claims/:id/admit | `{ total: count }` | **nothing** |
| Release | POST …/claims/:id/release | none | **nothing**; the player is told, no refund. One click, as drawn |
| Add walk-in | POST …/walk-ins | `{ stationId, hours, count, pricePaise }` | − (frees it; the cash stays counted) |
| − | POST …/walk-ins/free | `{ stationId }` | + |
| Block | POST …/blocks | `{ stationId, hours, count, why }` | **nothing in any app** (call 4) |
| Save hours / rules | GET then PUT /venues/:h | the venue as read, one part changed | saving again |
| Save a kind | PATCH …/stations/:id | changed fields | saving again |
| Add a kind | POST …/stations | `NewStation` | Archive |
| Archive / Restore | PATCH …/stations/:id | `{ archived }` | the other |
| Accept | POST …/events/:askId/accept | none | Let go; blocks the hours, tells the host |
| Decline | POST …/events/:askId/decline | `{}` | **nothing** (the host asks again): two clicks |
| Let go | POST …/events/:askId/release | `{}` | **nothing**; the host hears a no: two clicks |

## Writes ("use server")

`[host]/counter-actions.ts`: `checkIn`, `release`, `walkInPrice` (the GET, as an action), `addWalkIn`, `freeOne`, `block`. `[host]/venue/actions.ts`: `saveVenue(host, edit)` (edit is `{ week }` or `{ cutoffMinutes, logsWalkIns }`; reads, merges, parses with `VenueSetup`, PUTs), `saveKind`, `addKind`, `archiveKind`, `answerAsk(host, askId, "accept" | "decline" | "release")`. Every host, station, claim and ask id through `isUuid`; every body through the contract's schema before the call; each returns `{ ok: true } | { ok: false, message, error? }` and revalidates its page (`saveKind` and the ask actions revalidate Today too).

## Files

- new `console/src/venue.ts`, `venue.test.ts`: `openLine`, `bars(day, now)`, `freeNow`, `nextUp`, `stateOf(claim, now)`, `noShow`, `what`, `find(claims, text)`, `kindLine`, `kindDraft` / `kindBody`, `weekDraft` / `weekBody`, `CUTOFFS` / `cutoffOptions(minutes)`, `putBody(fresh, edit)`, `askLine`, `spanWords`.
- `console/src/nav.ts`, `nav.test.ts`: `venueSeat(t)` (Desk, or a venue's Admin); Venue in `navFor`.
- `console/src/app/(console)/[host]/page.tsx`: mounts `Today` for `venueSeat`.
- new `[host]/today.tsx` (the read and layout), `counter.tsx` (client: nudge, kinds, forms, Next up, search, Refresh), `counter-actions.ts`, `today.module.css`.
- new `[host]/venue/page.tsx`, `kinds.tsx`, `settings.tsx` (Hours, Rules), `asks.tsx`, `actions.ts`, `venue.module.css`.
- Reused untouched: `Figs`, `home.module.css` (`glass`, `tall`, `h2`, `row`, `dim`, `warn`), `ui.module.css`, `api.ts`, `home.ts` (`isUuid`, `count`, `rupees`, `clock`).

House rules as WEB22 to WEB24: `--orbit-*` only (amber is `--orbit-warn`; the hatch a CSS gradient), figures through `Figs`, open sections, the day's card the only card and nothing carded inside it, no eyebrow, glass pills and round − / +, 390 wide (the bar keeps its columns, the kind's controls wrap), every label tied to its input, India time, typed rupees parsed to paise.

Two PRs if one is too big: WEB25a Today and Desk; WEB25b Venue.

## What Team (WEB21) needs from a venue

Nothing from these files but `venueSeat` and `roleLine`. A venue's Team has two roles, Admin and Desk (the API's `crew` seat with no event); it invites with POST /hosts/:id/team `{ to, role: "admin" | "desk" }`; Desk starts on Accept, an Admin once the inviter confirms; invites lapse in 14 days (venue.ts:277, `teamFrom` at :283). Team adds its own nav item for any Admin; a Desk never sees it.

## Tests (`venue.test.ts`; `nav.test.ts` gains two)

- `bars`: a sports kind is hourly, gaming half-hourly; free is the API's number; a hold counts as booked; released and refunded take nothing; a freed walk-in stops at its end; more than 16 splits by share.
- `freeNow`: "1 of 2 pitches free now", "In use now", "Free now", "2 pitches" when shut.
- `stateOf`: opens at start − 15 min; open; late; 15 minutes on it can be released; checked in with its time; "2 of 4 in"; released; a live hold; a lapsed hold is gone.
- `nextUp`: two hours ahead, ended ones out, checked-in ones in; `find` by part of a name, any case.
- `openLine`: open, before, after, closed, a close past midnight.
- `kindBody`: rupees to paise; empty off-peak → null; off-peak not cheaper, outside the opening, no name, no price → each its line; a pitch sends no co-op or games; an edit sends no unit.
- `weekBody`: Monday-first rows to the Sunday-first week; Closed → null; "2 AM next day" → 26.
- `putBody`: changing hours keeps `cutoffMinutes`, `logsWalkIns`, `placeId` and the place; changing the cut-off keeps the week.
- `cutoffOptions(120)` picks "Up to 2 hours before"; `cutoffOptions(180)` adds its own.
- `askLine`: the day, the hours with one AM or PM, the units.
- `navFor`: venue Admin → Today, Venue, Host page, Inbox; Desk unchanged.

## Done

Types, the Console tests, lint and build pass. In the browser on a production build against a local API with a seeded venue (two pitches, one box, a gaming kind), at 1440 and 390: an Admin lands on Today and the bars match Play Partner's for the same day; a walk-in shows its cash, adds and shows in the bar, − frees it; a second tab's walk-in shows after Refresh and on coming back to the tab; Block hatches its hours; a late booking raises the nudge, Wait hides it, Release frees the cell and the player's Inbox says so; Check in shows its time; search finds a booking outside the two hours. A Desk sees Today and Inbox, and `/venue` is Page not found. On Venue: a price edit saves and Today's walk-in price follows; fewer pitches than booked shows the API's line and "Only Orbit can refund a booking."; Archive and Restore; an hours save, then GET shows the cut-off, walk-in switch and place unchanged; a cut-off save, then a player's cancel inside it is refused; an event host's ask (made through the API) shows, Accept blocks its hours on Today, Let go lifts them; Decline takes two clicks. A venue with no setup shows the Play Partner line on both pages.

## Calls for the owner (defaults taken unless told otherwise)

1. **A venue can't refund or cancel a booking**, though Play Partner, the player's app and one API message say it can. Default: the Console offers none and says "Only Orbit can refund a booking."; a later slice either fixes those three lines or builds a venue refund route with its take.
2. **Where a venue asks Orbit for a refund.** The Console has no Help or contact. Default: none shown.
3. **Today's freshness.** Default: no polling; "As of" and Refresh, a fresh read on coming back to the tab and after each write. Or every 30 seconds, as Play Partner.
4. **Unblock.** Default: left out, as the board and Play Partner; a mis-clicked Block stays till it ends. The route exists: a "Blocked" row with Unblock is a small add.
5. **Let go on a held event.** Default: included, two clicks. Or left out, as drawn.
6. **Decline's reason.** Default: none sent. Or an optional field under the ask.
7. **Cancel cut-off options.** Default: Play Partner's 1, 2, 4, 12, 24 hours. Or the board's 1, 3, 6, 24, with Play Partner changed to match.
8. **First setup, place and desk phone.** Default: Play Partner only.
9. **"We log walk-ins"** changes nothing. Default: the switch alone, no sub-line. Or drop it from both surfaces.
10. **Release in one click**, as the board and Play Partner, though it can't be undone. Or two.
11. **Free kinds** (₹0 an hour) are allowed by the contract. Default: not from the Console, as Play Partner.

### Critical Files for Implementation
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/api/src/slots/routes.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/contract/src/slots.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/host/src/station/day.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/host/src/station/venue.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/nav.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/app/(console)/[host]/page.tsx
- /Users/abhinavtej/Startups/orbit/docs/context/artifacts/console-canvas/indigo/project/VenueToday.dc.html and VenueSetup.dc.html
