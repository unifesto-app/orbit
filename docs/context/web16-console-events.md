# WEB16: Console Events (plan F42, B39; PM H5.8)

A host's Events page in the Console, from Take 2 (Events.dc.html: Upcoming, Drafts, Past), Take 18 (EventsNew: a new
host with one draft; an empty tab's grey line) and Take 19 (EventsFailed: "Couldn't load your events"). The boards are in
docs/context/artifacts/console-canvas/indigo/project (main checkout); Events.dc.html holds every state (`host`: punchline
or new, `load`: ok or failed).

## Who sees it

An **Admin of an event host**, the same test as Home (`seatOf(team) === "admin"` and `team.kind !== "venue"`). Anyone
else on `/<host>/events` gets Page not found (an Event lead's and Crew's pages come with WEB21). The nav gains **Events**
after Home for them only (nav.ts, still built pages only).

## Calls made here (the boards and plan don't settle them)

- **The row carries what the board shows.** Plan F42 says B39 needs no API, but the approved board shows a picture, the
  venue, status words, a draft's "Still needs" and "Edited", none of which `GET /hosts/:id/events` sends. Its rows gain
  them (below): additive, and only this route builds an `EventRow`.
- **Sales shows earnings**, as the owner called it for Home on 23 Dec: the event's `earningsPaise` from `/money`, so an
  event's number here is Home's Tonight number. The header stays "Sales".
- **Left out until their pages exist**, as on Home: New event and a draft's Continue (WEB19 Edit). Every row links to the
  event page that exists, `/events/<id>`; WEB17 moves it under the host.
- **Past's Payout column** has states the board doesn't draw: "Payout opens Mon 7 Dec" (the 3 days after the end),
  "Nothing to pay out" and "Cancelled". The Request pill shows only with a verified payout account (Money, WEB20, is
  where one is added); without one the row says "Payout ready" alone.
- **The series line** ("Every Friday") waits on series (B14, WEB26): the sub line is the place alone.

## API: `GET /hosts/:id/events` rows (contract `EventRow`, api/src/events/routes.ts)

Add to `EventRow` (contract/src/events.ts, required, nullable where said) and fill them in `toRow`:

- `picture`: the 4:3 `wide`, else the `poster`; null with neither.
- `venue`: the venue's name; null with none.
- `publishedAt`, `updatedAt` (ISO; `publishedAt` null on a draft).
- `pricePaise`: the lowest ticket price, as the buyer's card, null with no ticket types (so a status says Booking or Registration the same way the app and web do).
- `salesStartAt`: the earliest ticket type's sales start, only when every type has one; `salesEndAt`: the latest end,
  only when every type has one; else null. (The same rule as `statusEvent` in contract/src/status.ts.)
- `missing`: `PublishMissing[]`, what Publish would refuse for, in the publish check's order; `[]` on anything not a
  draft. Move the publish route's checks into one function both use, so the two never disagree.

The ticket-type numbers come from the grouped query that already sums capacity (one query, more aggregates; a type count
for `missing`). `rowColumns` gains the event columns needed (`poster`, `wide`, `venue`, `onlineLink`, `publishedAt`,
`updatedAt`). Update the contract test fixture and the API's events test for the new fields (a draft's `missing`, a
published event's `pricePaise` and sales window, `picture` preferring `wide`).

## Reads (server, in parallel, `read()` from console/src/api.ts)

`GET /hosts/:id/events` → `HostEvents`, and `GET /hosts/:id/money` → `HostMoney` (`events[]` by `eventId`: `earningsPaise`,
`availablePaise`, `requestedPaise`, `paidOutPaise`, `opensAt`; `payouts[]`; `account`). Either failing (not a 404) → the
failed state.

## The page (Events.dc.html lines 53–150)

Header (`ui.page` / `ui.pageHeader`, flex, wraps, gap 12): h1 "Events" (grows), then the search field (300px, max 100%,
44px tall, 22px radius, `--orbit-border` line, the magnifier icon, `type="search"`, label and placeholder "Search your
events"). No New event yet.

**Tabs** (`role="group"`, `aria-label="Which events"`, a pill row with a 1px border, 4px padding): Upcoming, Drafts, Past,
each a 36px button with `aria-pressed`, its count after it in `--orbit-text-2` 400. Past's count is "50+" when the API
sent its cap of 50 (`PAST_SHOWN`). Default Upcoming. The tab and the search live in the client component's state.

**The table** (a scroll box; inside, `min-width: 820px`, grid `minmax(0,1fr) 170px 200px 110px 230px`): a head row of
13/18 500 `--orbit-text-2` labels, then rows with a 1px `--orbit-hairline` top line, 12px padding. Each row's Event cell is
a link to `/events/<id>`: the picture 64×48 (corner 6, `object-fit: cover`, `alt=""`; none → an `--orbit-fill` block),
title (500 15/22), sub (13/18 `--orbit-text-2`).

| Tab | Event sub | When | 3rd | 4th | 5th |
| --- | --- | --- | --- | --- | --- |
| Upcoming | venue, else "Online", else area/city | "Today, 8 PM" / "Fri 18 Dec, 8 PM" | Sold: "31 of 40" + bar | Sales: ₹ earnings | Status: dot + words |
| Drafts | venue, else "No place yet" | as Upcoming, or "No date yet" | Still needs | Edited (grey) | (empty) |
| Past | as Upcoming | as Upcoming | Came: "34 of 37 came" + bar | Sales | Payout: dot + words, Request |

- **Sold**: "31 of 40" with a 140×4 bar (`sold / capacity`); "31 sold" and no bar without a capacity.
- **Came**: "34 of 37 came", the bar `checkedIn / sold`; "Nobody came" stays as "0 of 37 came"; with nothing sold,
  "None sold" and no bar.
- **Status** (Upcoming): `eventStatus` from contract/src/status.ts, given `startsAt`, `endsAt`, `announced`
  (`publishedAt`, else `startsAt`), `pricePaise ?? 0`, `capacity`, `left` (`capacity − sold`), `salesOpen`/`salesClose`
  (`salesStartAt`/`salesEndAt`), `cancelled`. Words: its `label`, except "opens" which drops the time ("Booking opens
  Fri 18 Dec"). Dot by `tone`: open a filled Lilac 8px dot; soon a 2px Lilac ring; closed a grey (`--orbit-text-2` at
  0.4, or the nearest token) dot.
- **Still needs** (Drafts): `missing` in words, the first capitalised, joined "A, B and C": poster → "a poster", when →
  "a date", where → "a place", category → "a category", tickets → "tickets". Nothing missing: "Ready to publish".
- **Edited** (Drafts, grey): from `updatedAt`: "Just now" under a minute, "N minutes ago" under an hour, "N hours ago"
  on the same India day, "Yesterday", else the day ("Mon 7 Dec").
- **Payout** (Past), from the event's `/money` line, the first that holds: cancelled → "Cancelled" (grey); no line or
  `earningsPaise <= 0` and nothing paid → "Nothing to pay out" (grey); `requestedPaise > 0` → "Payout requested" (ring);
  `availablePaise > 0` and `opensAt` ahead → "Payout opens Mon 7 Dec" (ring); `availablePaise > 0` → "Payout ready"
  (Lilac dot) with a **Request** pill when `account?.state === "verified"`; `paidOutPaise > 0` → "Paid out Tue 1 Dec"
  (grey; the day of this event's latest `paid` payout's `at`).
- **Request** asks for that event's `availablePaise` (`askPayout(host, amount, eventId)`). Done: the status becomes
  "Payout requested" (ring), the pill goes. Settled (`answerOf`'s settled): the API's reason on a line under the row, the
  pill goes. Failed: a line under the row spanning the grid, `--orbit-warn`, `role="alert"`, the pill stays. A pending
  Request disables its pill.

**Search** filters the current tab's rows by title (trimmed, case-insensitive); the counts stay. No rows with a search:
"No events match “<q>”." An empty tab with no search: "Nothing coming up yet", "No drafts", "Nothing past yet" (15/22,
`--orbit-text-2`; Take 18).

**Past paging**: the first 20 rows, then a glass pill "Show N older" that shows the rest. Not with a search.

**Failed** (Take 19): the header stays; in place of the tabs and table, `role="alert"`: an amber 10px dot, "Couldn't load
your events" (600 16/24) over "Orbit didn't answer." (`--orbit-text-2`), and a glass **Try again** pill that calls
`router.refresh()`.

**Loading**: the header renders at once; the body is in a Suspense whose fallback is the tabs' outline and five row
blocks, pulsing as Home's skeleton (none under `prefers-reduced-motion`), `aria-busy="true"`.

**Phone** (≤600px): the table keeps its 820px and scrolls sideways in its box, as the board; the header wraps and the
search takes the full width.

Numbers, money, dates and times through `Figs` (Inverter tabular). Money as `rupees()` from console/src/home.ts; "When" as
`tonightWhen()`; counts as `count()`.

## Home

Coming up's head gains the board's "All events" link (13px, `--orbit-text-2`) to `/<host>/events`, beside the h2
(Main.dc.html line 220).

## Files

- `contract/src/events.ts`, `contract/src/events.test.ts`: the new `EventRow` fields.
- `api/src/events/routes.ts` (rows, the shared publish check), `api/src/events/events.test.ts`.
- `console/src/nav.ts`, `console/src/nav.test.ts`: Events for an event host's Admin.
- new `console/src/events.ts`: the pure parts (each tab's rows and cells, status words, still-needs words, edited words,
  payout words, search, the past page).
- new `console/src/events.test.ts`.
- new `console/src/app/(console)/[host]/events/page.tsx` (server: who, reads, failed), `list.tsx` (client: tabs, search,
  rows, Request, Show older, Try again), `events.module.css`.
- `console/src/app/(console)/[host]/actions.ts`: `askPayout(host, amount, eventId?)`, the event id checked as a UUID.
- `console/src/app/(console)/[host]/home.tsx` (+ its CSS): the All events link.

## Tests (console/src/events.test.ts, nav.test.ts)

- Each tab's rows and counts from one `HostEvents`; Past's "50+" at the cap.
- Status words: Filling fast, Booking open, "Booking opens Fri 18 Dec", Just announced, Registration for a free event,
  Cancelled; each dot tone.
- Still needs: one, two and three items; "Ready to publish".
- Edited: just now, minutes, hours, Yesterday, a date.
- Payout: each state above, in order; Request only with a verified account.
- Search keeps the counts; the empty and no-match lines; Show older's count.
- nav: Events for an event host's Admin only (not a venue Admin, Desk, Lead or Crew).

## Done

`pnpm typecheck`, the contract, API (own test DB) and Console tests, lint and build pass. In the browser on a production
build against a local API with seeded data, as an event host's Admin, at 1440 and 390: the three tabs match
Events.dc.html; a new host with one draft matches EventsNew; the API stopped shows EventsFailed and Try again recovers;
Request on a ready past event turns it to Payout requested.
