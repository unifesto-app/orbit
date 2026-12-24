# WEB18: Console, an event's Attendees and Door, with CSV export (plan F42 B41, B12; PM H10.5)

Two more tabs on WEB17's event page (EventAttendees.dc.html, EventDoor.dc.html, and PhoneDoor.dc.html / PhoneDoorOffline.dc.html for the Door at 390 and with no connection). Everything runs on the door routes as they are: the guest read, admit and undo (api/src/checkin.ts). **No API or contract change**, at the price of the board lines corrected below. Event Partner's door (host/src/app/scan.tsx, launch/door.ts) supplies the rules.

## What WEB18 adds to WEB17

- Two entries in `TABS` (`event.ts`), between Tickets and Messages: Attendees → `/attendees`, Door → `/door`. The layout, header, `eventOf` gate and CSS module are WEB17's, untouched.
- Two folders, one route handler, three actions, and the door's pure rules in `event.ts`.
- Overview's "In" tile already reads the same guest read.

## Who sees it

An Admin of the host. Both pages call `eventOf` and answer Page not found with no Admin seat. The API's door takes any started seat today (checkin.ts:121); the Console waits for API1 before opening the Door to a lead or Crew (WEB21: CrewDoor, LeadEvent).

## Calls made here (the board against the API)

- **Attendees columns.** Board: Name, Ticket, Code, Booked, Checked in. The guest read sends `id, name, quantity, admitted, checkedInAt` and no more (`DoorGuest`, contract/src/checkin.ts:20). Columns shipped: **Name**, **Tickets** (2), **In** ("Not in yet", "1 of 2 in", "In"), **Checked in** (the first arrival's time; a day too when not today). The other three need B12's attendee read (call 1).
- **"33 people · 24 in"**: `booked` and `in`, counted in seats. Kept.
- **Search "Name or ticket code".** The list holds no codes, so search asks the API: `?q=`, from 2 characters, matching part of a name or a whole code, at most 50 rows (checkin.ts:23, :181). It also matches a whole phone number or email; the placeholder stays the board's.
- **"Show all 33".** The page shows 50 rows, then **Show all <n>** for the rest of what was read.
- **The read stops at 500 bookings**, by name, with no paging (checkin.ts:22). At 500 rows, a line under the table: "First 500 bookings by name. Search finds anyone else."
- **Export CSV** is made in the Console from the same read; see the next section.
- **Guests without a booking** (the board's "Guest · G4K2Q9TS" rows, Add guest): no table and no route (EVENT22). The API has no comp ticket or host-made booking either (`bookings.source` "host" is never written). Nothing ships under that name, and no row is ever labelled Guest.
- **Door bars** "Front door 21 · Back gate 3" (F42 says per ticket type): the API keeps no door point, and the guest read carries no ticket type. Left out.
- **Last in line** "8:38 PM · Front door · by Meera": the host's read has no door and no `by` (only Galaxy's has). Line: the time alone. For a row let in here: "Just now · by you".
- **Still to come line** "General × 2 · 2ZXC4VBN": no type, no code. Line: "2 tickets", or "2 tickets · 1 of 2 in".
- **Add a walk-in · They pay ₹299 on their own phone**: no door-sale route (B13). Left out.
- **Let in on a group** admits everyone still out on the ticket, as the board (`{ from: admitted, total: quantity }`). The phone app asks how many (call 2).
- **Undo** shows on rows let in during this visit, as the board; it goes back to the count before (`{ from: quantity, total: before }`) (call 3).
- **" · No connection"** (Take 19): shown after a Let in, Undo or Find that got no answer; cleared by the next that did. Event Partner says "No signal"; the board's words win.
- **A failed Let in keeps its row** and the count, with "Couldn't let them in. Try again." (`role="alert"`). The retry sends the same from and total, so it is safe.
- **Door hours.** Check-in runs from 24 hours before the start to 3 hours after the end (`doorShut`, checkin.ts:37). Outside it, no Let in or Undo, and one line: "Check-in opens 24 hours before the start." or "Check-in for this event has closed." A draft or a cancelled event: the first line, or "This event is cancelled."
- **Live numbers.** No polling. The read runs on open, with every Find, and when the window regains focus; a Let in or Undo here moves the count at once (call 4).

## CSV export

`GET /<host>/events/<id>/attendees/csv`, a route handler, as Money's agreement PDF (`money/agreement/pdf/route.ts`). It reads the guest list fresh and answers `text/csv; charset=utf-8` with a BOM (Excel) and `Content-Disposition: attachment; filename="<slug>-attendees.csv"`.

- **Columns**: Name, Tickets, In, Checked in ("11 Dec 2026, 8:35 PM", India time; blank when not in).
- **Rows**: every confirmed booking the read gives, by name: at most 500, in one read. The API has no page or offset to ask for more.
- Each cell is quoted. A cell starting with `=`, `+`, `-` or `@` gets a leading `'`: names are typed by buyers, and a spreadsheet would run them.
- No Admin seat or a bad id: 404. The read failing: 502 with the API's message as text.
- **Export CSV** is a link pill with `download`, so it needs no script.

A full list past 500, with ticket, code and booked date, needs B12's `GET /hosts/:hostId/events/:eventId/attendees?format=csv`. That is not part of this slice.

## Reads (server, on open only)

`eventOf(host, id)`, then GET /hosts/:host/events/:id/guests on both pages. Failing: "This didn't load. Reload to try again." (`role="alert"`) under the tabs.

## Attendees: `/attendees`

One row on top: the search field (`type="search"`, `aria-label` "Search people", placeholder "Name or ticket code"), "33 people · 24 in" through `Figs`, **Export CSV**.

The table: Name, Tickets, In, Checked in; "Not in yet" in the dim colour and as words. At 390 each person is two lines: the name, then "2 tickets · In · 8:35 PM".

- Typing 2 or more characters asks the API after 250 ms and shows its rows; one character keeps the list.
- "Nobody matches "<q>"." with none.
- A search that got no answer: "Couldn't search. Try again." (`role="alert"`), and the list stays.
- Nobody booked: "Nobody has booked yet." and no Export.

## Door: `/door` (and the phone boards at 390)

- **The count**: the big figure, then "In, of 33 · 9 still to come", with " · No connection" when it applies (`aria-live="polite"`).
- **Still to come**: Find (`aria-label` "Find someone", "Find by name or ticket code"), then rows of name over line, with **Let in** (glass pill, 44 tall; "Letting in…" while it goes).
  - Find asks the API as Attendees does. A match with everyone in shows "In at 8:35 PM" and no pill.
  - Everyone in: "Everyone's in."
- **Last in**: the five latest by `checkedInAt`, name ("Aditya Rao × 2") over the time; **Undo** on this visit's.
- At 390, as the board's own order: the count, Still to come, then Last in.

After a Let in: the row leaves Still to come, joins Last in on top, the count rises by the seats, and focus goes to that row's line in Last in (never the next row's Let in, so a held Enter can't admit the next person), without scrolling. After an Undo: the reverse, to its line in Still to come.

| The API answers | The row |
| --- | --- |
| 200 | moves; counts change |
| 409 `changed` (another door moved it) | takes the fresh guest from the answer, with "Changed at another door."; the whole list is read again |
| 200 that did nothing: from 0, not a retry of a Let in that got no answer, and `checkedInAt` more than 5 s before the click (another door let them all in; the API's `stale` treats it as a no-op) | the action answers `already`: the row shows "In at 8:10 PM", no pill, no Undo; the whole list is read again |
| 409 `cancelled`, `early`, `ended` | stays without its pill, with the API's message |
| 409 `hostClosed` | stays, with the API's message |
| 404 | "This ticket is gone. Reload." |
| no answer, 5xx | stays as it was: "Couldn't let them in. Try again." / "Couldn't undo. Try again."; the head says " · No connection" for no answer |

## What runs, and what can't be undone

| Action | Call | Body | Undone by |
| --- | --- | --- | --- |
| Let in | POST /hosts/:host/check-in/:bookingId/admit (checkin.ts:155) | `{ from, total }` | Undo, while the door is open |
| Undo | POST …/undo | `{ from, total }` | Let in |
| Find, Search | GET /hosts/:host/events/:id/guests?q= | none | (a read) |

Nothing here is beyond undoing while check-in is open; once it closes, only Orbit can undo (Galaxy).

## Writes ("use server", `[id]/actions.ts`, added to WEB17's)

- `letIn(host, bookingId, from, total)` and `undoIn(…)`: `isUuid` on both ids, `CheckInTotal` on the counts. They return `{ ok: true, guest } | { ok: false, message, code?, guest? }`.
- `findGuests(host, eventId, q)`: `isUuid`, q trimmed and 2 to 100 long, returns `DoorGuests` or the failure.
- Nothing is revalidated: the row settles in place, as Home's.
- A thrown action (the network dropped) is caught in the client with `unstable_rethrow`, as `waiting.tsx`, and is the "no answer" case.

## Files

- `console/src/event.ts`, `event.test.ts` (WEB17's, extended):
  - `TABS` gains two.
  - Rows and lines: `peopleRows`, `inWord`, `checkedInLine`, `countLine(n, offline)`, `stillToCome`, `lastIn`.
  - Door rules: `admitBody`, `undoBody`, `afterAdmit`, `afterUndo` (list and counts after a change), `afterFail(code, action)`, `doorState(event, now)`, `capped(guests)`.
  - Export: `csvOf(guests)`, `csvCell`.
- new `[host]/events/[id]/attendees/page.tsx`, `people.tsx` (client: search, Show all), `csv/route.ts`.
- new `[host]/events/[id]/door/page.tsx`, `door.tsx` (client: the lists, Let in, Undo, Find, the focus re-read).
- `[host]/events/[id]/actions.ts`: the three above.
- `[host]/events/[id]/event.module.css`: the table, the door's two columns and its 390 order.

House rules as WEB17.

## Tests (`event.test.ts`)

- `peopleRows`: one seat, a part-admitted group, all in, a guest with no name ("Guest").
- `csvOf`: the header; a comma and a quote in a name; `=HYPERLINK(…)` gets its `'`; the India time across midnight; blank when not in.
- `capped`: 499 no, 500 yes.
- `stillToCome`, `lastIn`: order, five at most, a group's "× 2".
- `afterAdmit`, `afterUndo`: the count moves by the seats and back.
- **A failed Let in leaves the row and its count** (F42's test). `changed` swaps in the fresh guest. `ended` drops the pill.
- `countLine`: with and without " · No connection".
- `doorState`: 25 hours before, 24 hours before, 3 hours after the end, a draft, cancelled.

## Done

Types, the Console tests, lint and build pass. In the browser on a production build against a local API with seeded bookings (one seat, a group, one already in), at 1440 and 390:
- both tabs show in the row between Tickets and Messages;
- Attendees lists, searches by part of a name and by a whole code, and says "Nobody matches";
- Export CSV downloads, opens in a spreadsheet with four columns, and a name starting with `=` stays text;
- on the Door, Let in moves the row and the count, and Undo brings it back;
- with the API stopped, a Let in keeps its row with its line and " · No connection", and the retry works once it is back;
- a ticket let in on Event Partner at the same time answers "Changed at another door.";
- an event 2 days out shows the opens line and no pills;
- at 390 the order is the count, Still to come, Last in, and every pill is 44 tall.

## Calls for the owner (defaults taken unless told otherwise)

1. **Ticket, Code, Booked; the door bars; "by Meera".** They need B12's attendee read (type, code, booked date, who let them in). Default: ship the four columns now; B12 fills the rest and lifts the 500 cap.
2. **A group at the door.** Default: Let in admits everyone still out, as the board. Or ask "How many are here?", as the phone app.
3. **Undo.** Default: only on rows let in during this visit, as the board. Or on every Last in row (the API allows it while the door is open).
4. **Live door.** Default: no polling; re-read on Find and on focus. Or every 30 seconds while the tab is in view.
5. **Add a walk-in** and **Add guest.** Default: both left out until B13 and EVENT22; no disabled pills.
6. **The Door for Crew and a lead.** Default: Admin only until API1, though today's API would let any seat in.

### Critical Files for Implementation
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/app/(console)/events/[id]/page.tsx (moves; with forms.tsx and actions.ts beside it)
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/app/(console)/[host]/waiting.tsx (reused; with [host]/actions.ts and console/src/home.ts)
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/api/src/checkin.ts (guest read, admit, undo; contract/src/checkin.ts)
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/host/src/launch/door.ts (door rules to port; also launch/messages.ts, launch/cancel.ts)
- /Users/abhinavtej/Startups/orbit/docs/context/artifacts/console-canvas/indigo/project/Event.dc.html (the one board behind all seven)
