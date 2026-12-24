# WEB17: Console, an event's Overview, Tickets and Messages (plan F42 B40; PM H10.4)

The event page under its host, with a header, a tab row and three tabs (Event.dc.html, EventTickets.dc.html, EventMessages.dc.html: one board at `tab` overview | tickets | messages). Every route exists (B5 stats, B7 reach, B9 refund asks, ticket types, announcements). **No API or contract change**, at the price of the board lines corrected below. Event Partner ships the same reads (host/src/app/event/[id].tsx, launch/cancel.ts, messages.ts, refund.ts); its words and rules fill the board's gaps.

## What's there today

- **`/events/[id]`** (`console/src/app/(console)/events/[id]/`: page.tsx, forms.tsx, actions.ts, event.module.css): Announce, the automatic switches and Sent, in `ui.container` cards. **Moves** to `[host]/events/[id]/messages`, restyled as open sections.
- **Links to it**, all at the old path: `[host]/events/list.tsx:131`, `[host]/home.tsx:66` and `:141`. **Changed** to `/${host}/events/${id}`.
- **Home's Waiting on you** (`[host]/waiting.tsx`, `[host]/actions.ts` `approveRefund` / `declineRefund`, `home.ts` `waiting`, `answerOf`): **reused** as is for this event's refund asks.
- **Money's words** (`money.ts` `planLabel`, `events.ts` `payoutOf`, `home.ts` `rupees`, `count`, `when`, `clock`, `checkInOpen`): reused.
- No event edit page yet (B42), and no Team page (WEB21).

## Who sees it

An Admin of the event's host. GET /events/:id answers Admins only (`adminOfEvent`, api/src/events/routes.ts:194), so that read is the gate. An event under another host's id is Page not found.

A host-level seat (Desk, Crew on the host) can read an event's Sent list today (announcements.ts:40 seats through `teamOf`, which takes only seats with no event: access.ts:111). That stays: with no Admin seat, `/messages` shows Sent alone, with no header facts, tabs or forms, the announcements read deciding (a 404 is Page not found), and every other tab is Page not found. Event seats (Event lead, Crew on one event) get that 404 and wait on API1.

## Calls made here (the board against the API)

- **Tabs are routes**, not pressed buttons: each tab has its own reads. A `nav` of links with `aria-current="page"`, in the board's glass group, scrolling sideways at 390. This slice ships Overview, Tickets and Messages. `TABS` in `event.ts` is one list in board order, so WEB18 adds Attendees and Door, and WEB21 adds Team, as one entry and one folder each.
- **"Edit event"** pill: no page to open. Left out until B42 lands; nothing dead ships.
- **"Event page"** and **Copy link** show only for a published event (a draft has no public page). The address is `heyorbit.in/event/<slug>`.
- **Status word** by the title ("On now"): from `TeamEvent` alone. Draft; Cancelled; On now (between start and end); Ended; else the day ("Fri 11 Dec"). Text, never colour alone.
- **Page views · 412**: no host read of views exists (only Galaxy's, api/src/visits.ts:100). Tile left out; three tiles (call 1).
- **"Sold · 9 left"**: from stats `types` (api/src/events/stats.ts:118). With any type unlimited: "31" over "Sold", as Event Partner's `capacityOf`.
- **Sales ₹9,269**: this event's `salesPaise` in GET /hosts/:id/money (api/src/payments/host.ts:46).
- **"In · 9 still to come"**: `booked` and `in` from the door read (api/src/checkin.ts:181). Hidden for a draft.
- **Sold a day**: stats `days`, every day since sales opened; the last 30 are drawn. Label: "Tickets sold each day since <first day>, <n> in all, most on <day>". No sales: section left out.
- **Waiting on you**: this event's refund asks that are the host's to answer, in Home's rows with Approve and Decline. The board's Crew invite row with Send again belongs to WEB21. No rows: section left out.
- **"When · every Friday"**: series aren't built (EVENT16). Label is "When".
- **"Good to know · Free seating, 18+"**: left out; it's the edit page's content.
- **Money aside**: rows from this event's money entry: Ticket sales ("31 tickets"), Refunded, Orbit commission ("5% from buyers, 0% from you", `planLabel`), "Buyer fee you included" only when above ₹0, then Earned. The payout line is `payoutOf`'s status ("Payout opens Mon 14 Dec", "Payout ready", "Payout requested", "Paid out …") and a link "Money". No request button here.
- **"Sales close · At the start, 8 PM"** is false: with no close set, booking runs until the event ends (api/src/bookings.ts:61, :67). Corrected: the set time, else "When it ends, 10 PM".
- **Guest list** with Add a guest and Remove: no table and no route (EVENT22, B12). Left out.
- **Refunds row** "after your window closed at 8 PM · With Orbit": the API sends `decides` and `hostUntil`. Row line: "<asked at> · with Orbit since <hostUntil>", state word right.
- **Refunds foot line** "You decide refunds until 24 hours before the start": the rule is 3 days from the ask or 24 hours before the start, whichever is first (refund-requests.ts:29). Corrected: "You decide for 3 days, and never in the last 24 hours before the start. After that, Orbit does."
- **Sent's second row** ("on its own, a day before · 30 reached"): GET announcements lists the host's messages only (announcements.ts:86). Sent, and its count, are host messages.
- **Send to**: the radios gain B7's counts ("Every ticket holder · 31", "Only those not checked in · 9"; announcements.ts:100–101). Send is off with nothing typed, 0 left today, or 0 to reach.
- **"Sent on their own"** is the h2 (today: "Automatic messages"). Save stays, as the board.

## Reads (server, on open only; `Promise.all` per page)

Every page starts from `eventOf(host, id)` (React `cache`, so the layout and the page share one call): `isUuid` on both ids, then GET /events/:id. A 404 means not an Admin (null). A `hostId` that isn't `host` is Page not found.

- **Layout**: `eventOf`.
- **Overview**: GET /events/:id/stats, /hosts/:host/money, /hosts/:host/refund-requests?event=:id, /hosts/:host/events/:id/guests (counts only).
- **Tickets**: GET /events/:id/tickets, /events/:id/stats (sold per type), /hosts/:host/refund-requests?event=:id.
- **Messages**: GET /events/:id/announcements.

The event failing: "This didn't load. Reload to try again." (`role="alert"`). Any other read failing: the same line in its own section; the rest draws.

## The header and tabs (`layout.tsx`)

Back (44 circle, to `/${host}/events`, `aria-label` "Back to Events"), h1 the title, the status word, **Event page** (new tab, published only). Under it the tab row. Without an Admin seat: children only.

## Overview

- **Tiles**: Sold, Sales, In. Figures through `Figs`, value first and label after.
- **Sold a day**: bars, with first day, a mid day and "Today" (or the end day once ended) under them.
- **Waiting on you** `<n>`: Home's `Waiting` with this event's rows.
- **Aside** (under the rest at 390): the picture (`wide`, else `poster` cropped to 4:3, else a plain block); When ("Fri 11 Dec, 8 to 10 PM", or "No date yet"); Where (venue over address or area; "Online"); Link with **Copy link** ("Copied" for 2 seconds, `aria-live`); **Money** as above.

## Tickets

**Ticket types**: a table of Ticket (name over note), Price ("Free" at ₹0), Sold ("31 of 40" with a bar; "31" with no limit), Sales close, and **Edit**. Under it **Add a ticket type**. At 390 each type stacks into rows of label left, value right.

Edit opens the form in place of its row; Add opens it under the table. One is open at a time, and focus goes to Name.
- Name (max 60); Price in ₹ (`inputmode="decimal"`, parsed to paise; 0 or from ₹1); How many (placeholder "No limit"); Sales open and Sales close (`datetime-local`, India time, `fromBox`); Note, optional (max 200, "One ticket covers four"); Most per booking (1 to 10).
- **Save ticket** / **Add ticket** and Cancel. Edit sends only what changed.
- **Remove ticket** inside Edit: two clicks ("Remove? Click again", 3 seconds).

A cancelled or ended event shows no Edit, Add or Remove, and the line "This event has ended, so its tickets are locked." or "A cancelled event can't be edited." (the API's words). No types: "No ticket types yet."

**Refunds** `<n>`: every ask on the event, newest first. Each row: "<name> asked for ₹299 back", the asked time, and the state: "You decide until <when>" (with Home's Approve and Decline), "With Orbit", "Refunded", "Declined", "Closed". Then the corrected foot line. None: section left out.

## Messages

- **Announce**: Message (textarea, max 500); Send to (two radios with counts); **Send**; "2 of 3 left today. Each goes by push and inbox." At 0 left: "That's all 3 for today. More tomorrow."
- In place of the form: a draft → "Messages open once the event is published."; cancelled → "This event is cancelled."; over a week past the end → "This event ended more than a week ago, so announcements are closed."
- **Sent on their own**: the three checkboxes and **Save** ("Saved" after).
- **Sent** `<n>`: text, then "Today, 6:02 PM · Everyone · 31 reached · by Sana Rao". None: "Nothing sent yet."

## What runs, and what can't be undone

| Action | Call | Undone by |
| --- | --- | --- |
| Add ticket | POST /events/:id/tickets (routes.ts:778) | Remove, until someone books |
| Save ticket | PATCH /events/:id/tickets/:tid (:803) | Edit again; price locks once booked |
| Remove ticket | DELETE /events/:id/tickets/:tid (:833) | **nothing**: two clicks |
| Approve refund | POST /hosts/:id/refund-requests/:rid/approve | **nothing**: money goes back (Home's row, as built) |
| Decline refund | …/decline `{ reason }` | **nothing**; the buyer reads the reason |
| Send | POST /events/:id/announcements (announcements.ts:52) | **nothing**: it reaches every holder; 3 a day |
| Save switches | PUT /events/:id/auto-messages (:107) | Save again |

Refusals show the API's own message (`role="alert"`): `hasBookings`, `belowTaken`, `tooManyTickets`, `lastTicket`, `cancelled`, `ended`, `hostClosed`, `notNow`, `tooMany`, `invalid` → "Check what you typed and try again." A Send that got no answer, or a 5xx, says Event Partner's line: "It may have gone. Check Sent before sending again." (the API tells holders before it answers).

## Writes ("use server", `[id]/actions.ts`)

`addTicket`, `saveTicket`, `removeTicket`, `announce`, `saveAuto`. Each checks `isUuid` on every id, parses with the contract (`NewTicketType`, `EditTicketType`, `NewAnnouncement`), returns `{ ok: true } | { ok: false, message }` and revalidates the event's path. Refunds use `[host]/actions.ts` unchanged.

## Files

- new `console/src/event.ts`, `event.test.ts`: `TABS`, `tabHref`, `statusWord`, `tiles`, `soldBars`, `barsLabel`, `whenLine`, `whereLines`, `moneyRows`, `ticketRows`, `closesLine`, `ticketBody(draft, old?)`, `paiseOf`, `refundRows`, `reachOf`, `canSend`, `sentLine`, `announceOff`, `sendError`.
- new `[host]/events/[id]/layout.tsx`, `load.ts` (`eventOf`), `tabs.tsx` (client, `usePathname`), `page.tsx` (Overview), `copy.tsx` (Copy link), `tickets/page.tsx`, `tickets/form.tsx`, `messages/page.tsx`, `actions.ts`.
- moved: `events/[id]/forms.tsx` → `[host]/events/[id]/messages/forms.tsx`; `event.module.css` → `[host]/events/[id]/event.module.css`, rewritten as open sections on `--orbit-*`.
- `(console)/events/[id]/page.tsx`: becomes a redirect. The host comes from GET /events/:id; without an Admin seat, the first `/me` team with a host-level Desk seat (→ `/messages`, where the announcements read decides); else Page not found. Another failure of the read says "This didn't load. Reload to try again." Its actions.ts goes.
- `[host]/events/list.tsx:131`, `[host]/home.tsx:66`, `:141`: the new address.
- `[host]/waiting.tsx`: nothing; imported.

House rules as WEB22 to WEB24: `--orbit-*` only, figures through `Figs`, open sections, no card in a card, no icon in a row, value first and label after, glass pills and circles, 390 wide, every label tied to its input, India time, paise integers, the picture 4:3.

## Tests (`event.test.ts`)

- `statusWord`: draft, cancelled, on now at the start and end minute, ended, a day ahead.
- `tiles`: with and without a limit; a draft has no In.
- `soldBars`: 0 days, 1 day, 45 days → the last 30; the label's "most on".
- `closesLine`: a set close; none → "When it ends".
- `ticketBody`: "299" → 29900; "0.5" refused; blank How many → null; an edit sends only what changed; close before open refused.
- `refundRows`: each state's word; the host's open one is answerable only before `hostUntil`.
- `canSend`: off at 0 left, at 0 to reach, at blank text. `reachOf` for both audiences.
- `announceOff`: draft, cancelled, 8 days past the end.
- `sendError`: status 0 and 500 → "It may have gone…".
- `tabHref`: Overview is the bare address.

## Done

Types, the Console tests, lint and build pass. In the browser on a production build against a local API with seeded data, at 1440 and 390:
- an Events row and Home's Tonight open the event; Back returns to Events;
- the three tabs keep the header; a draft shows no Event page link, and Messages says its line;
- the tiles match Event Partner's event screen;
- a ticket type adds, edits (the price is refused once booked, in the API's words) and removes in two clicks;
- a refund approves from Overview and reads "Refunded" on Tickets;
- a message sends, the count drops to 2 of 3, and the fourth is refused;
- the switches save;
- another host's event id is Page not found; the old `/events/<id>` lands on the new page.

## Calls for the owner (defaults taken unless told otherwise)

1. **Page views** have no host read. Default: three tiles. Or a fourth, "Saved" (`TeamEvent.saved`, shown from 10 up).
2. **Refunds on two tabs.** Default: answerable on Overview's Waiting on you and on Tickets' Refunds, both Home's row. Or Tickets read-only.
3. **Remove ticket** isn't on the board. Default: inside Edit, two clicks, as Event Partner's sheet.
4. **Reach counts.** Default: on the radio labels, button "Send" as the board. Or Event Partner's "Send to 31 people".
5. **The old `/events/[id]`.** Default: a redirect, so Crew's read of Sent still works. Or delete it.
6. **"Good to know"** and **"every Friday"**. Default: left out until the edit page (B42) and series (EVENT16).
7. **Guest list.** Default: left out until EVENT22; no placeholder.
