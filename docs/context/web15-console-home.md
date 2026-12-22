# WEB15: Console Home (plan F42, B38)

The Home page of an event host in the Console, from Take 1 (Main.dc.html), Take 18 (new host, loading) and Take 19
(a refund that fails to approve). The boards are in docs/context/artifacts/console-canvas/indigo/project (main checkout):
Main.dc.html holds every state (`state`: normal, new, loading, failed); PhoneHome is the same at 390 wide.

## Who sees it

Only an **Admin of an event host** (`seatOf(team) === "admin"` and `team.kind !== "venue"`). Every read below is
Admin-only in the API. Everyone else keeps WEB14's header-only page: a venue Admin or Desk ("Today", WEB25), an Event lead
or Crew (their pages come later).

## Owner's calls (23 Dec)

- **Sales shows earnings**, not gross sales. The stats API only has earnings (after Orbit's fee and refunds), so the
  number is worded as earnings: "Earned in the last 30 days · 272 tickets".
- **Waiting on you lists only what Home can act on**: refund asks and a payout ready to ask for. The draft row
  ("Continue": Edit is WEB19) and the Crew invite row ("Send again": no API) are left out until those exist.
- **Decline takes a reason in the row**: the API needs one the buyer reads. Approve stays one click.

Also left out, as they have nowhere to go yet: the header's search (no host-wide search API) and New event (WEB19);
"Door list" and "Edit event" on Tonight (WEB17/WEB19); "All events" (WEB16). Tonight's "Announce" and Coming up's rows
link to the existing `/events/<id>` page (its messages). WEB16/WEB17 move those links when the event pages land.

## Reads (in parallel, server side, `read()` from console/src/api.ts)

- `GET /hosts/:id/stats` → `HostStats` (contract/src/hosts.ts): `days` (30, oldest first, India days, `tickets`,
  `earningsPaise`), `lastDays`, `week`, `lastWeek`, `weeks`, `followers`, `newFollowers` (this week).
- `GET /hosts/:id/events` → `HostEvents`: `drafts`, `upcoming`, `past` of `EventRow` (`sold`, `capacity`, ...).
- `GET /hosts/:id/refund-requests` → `RefundAsk[]` (contract/src/money.ts).
- `GET /hosts/:id/money` → `HostMoney`: `readyPaise`, `account` (masked `PayoutAccount`), `events` (per-event
  `earningsPaise`, `availablePaise`, `endsAt`), `payouts`.
- `GET /hosts/:id` → `HostPage` (`slug` for the page link).
- For each event under Tonight only: `GET /events/:id` (`TeamEvent`: `wide` 4:3 else `poster`, `place.venue`,
  `online`) and `GET /events/:id/team` (`EventTeam`: count of `members` with role crew).

If any of the five host reads fails, the page shows its h1 and one line, `role="alert"`: "Home didn't load. Reload to
try again." A Tonight event's extra reads failing just leave out its picture/venue/crew bits.

## The page (Main.dc.html lines 99–275; its CSS lines 13–45)

Header: h1 "Home" (as WEB14, `ui.page` / `ui.pageHeader` / `ui.h1`). Below it two columns that wrap: main
(`flex: 2 1 520px`, sections 48px apart) and aside (`flex: 1 1 260px`), gap 48px 56px.

**Tonight** (main; only when an event's check-in is open: from 24h before its start to 3h after its end). The h2 is the
day word, "Tonight", "Today" or "Tomorrow" (night is 5 PM to 5 AM, India time). One card per open event, soonest first,
grouped under their word. Port `istDay`, `checkInOpen`, `dayWord` and `split`'s grouping from host/src/launch/day.ts
into console/src/home.ts (a comment names the source; don't import across apps). Card, grid 224px + 1fr:
- the picture 224×168, `wide` else `poster`, `object-fit: cover`, corner 6px; none → an `--orbit-fill` block. `alt=""`.
- h3 title (Inverter 22/28); line "Today, 8 PM · Blue Door Café" (`place.venue`, or "Online").
- a 6px bar `sold / capacity` (no bar when capacity is null), then "**31 of 40 sold** · ₹9,269 · 1 Crew on it": the
  event's `earningsPaise` from `/money` (left out when 0), the crew count (left out when 0). "31 sold" without a capacity.
- one pill link "Announce" → `/events/<id>`.

**Waiting on you** (main). h2 "Waiting on you" + the count of open rows in `--orbit-text-2` (DM Sans 400). The section
is left out when there's nothing. Rows, 12px padding, text left, buttons right (36px pills; the right one has the glass
highlight):
1. Each refund ask with `status === "open"`, `decides === "host"` and `hostUntil` still ahead, oldest first:
   "Riya Sharma asked for ₹499 back" (`buyerName`, else "A buyer"; `amountPaise`. Never "her"/"his": no pronouns) /
   "Year-end Roast, Sat 26 Dec · you decide until Fri 25 Dec, 7 PM". Buttons **Decline**, **Approve**.
   - Approve → done: "Approved. ₹499 goes back to Riya."
   - Decline → the row shows a text field (label "Why? Riya reads this", 3–500 characters) with **Back** and
     **Decline**; sending it → done: "Declined. Riya keeps the ticket."
2. The payout, when `readyPaise > 0`, `account?.state === "verified"` and no payout has `status === "requested"`:
   "₹11,063 is ready to pay out" / "From Late Night Laughs, Fri 4 Dec · to HDFC ••4821" (the one `/money` event with
   `availablePaise > 0`, its `endsAt` day; with several, "From 3 events"). Button **Request** asks for `readyPaise`
   with no `eventId` → done: "Requested. We'll tell you when it's sent."

A done row keeps its place, its buttons go, its second line becomes the done text, the first line fades to 0.64.
A failed action keeps the row and its buttons and adds a line under it in `--orbit-warn`, `role="alert"` (Take 19):
- approve: "Couldn't approve. Try again."; decline: "Couldn't decline. Try again."; request: "Couldn't request. Try again."
- 409 `weekly` → "You can ask once a week. Next on Fri 1 Jan." (from the error's `nextAskAt`);
  409 `agreementNeeded` → "Sign the payout agreement first."
- Any other 409, or 400 `tooMuch`: the action calls `revalidatePath` so Home re-reads and the row shows what's true now.

**Sales** (main). A client component given `stats`; Week/Month toggle (default Month) changes all of it:
- the big number, Inverter 44/48: the earnings summed over the range (last 7 or 30 of `days`), in rupees.
- a Lilac pill with the change against the range before (`week` vs `lastWeek`; the 30 days vs `lastDays`): "+18%" or
  "−5%", whole percent; left out when the range before was 0 or it rounds to 0.
- the line: "Earned in the last 30 days · 272 tickets" (7 for Week). With no tickets in the range: "No tickets sold
  yet" when the host has never sold (all `days`, `lastDays` and `weeks` are 0), else "No tickets sold in the last
  30 days".
- the chart, in the page's one card (border `--orbit-border`, radius 39px, `corner-shape: squircle`), left out when all
  30 days are 0: "Tickets sold a day", the Week/Month group (`role="group"`, `aria-label="Range"`, `aria-pressed`),
  an SVG line + Lilac wash of `days[].tickets` (`role="img"`, `aria-label` "Tickets sold a day over the last 30 days,
  272 in all"), the end dot, axis labels: first day, middle day, "Today".

**Coming up** (aside). Drafts and upcoming events not under Tonight, soonest first, drafts without a date last, three at
most. Each a link to `/events/<id>`: title (500 15/22); "Sun 13 Dec, 6 PM · 4 of 40 sold" (a draft: "Draft"; no date:
"No date yet"); a 4px bar `sold / capacity`. Left out when empty.

**Your page** (aside). Followers in Inverter 32/36, a "+36" Lilac pill when `newFollowers > 0`, the line "Followers ·
36 new this week" (or "Followers"), and a pill link "heyorbit.in/h/<slug>" with the ↗ icon to
`https://heyorbit.in/h/<slug>`, new tab.

**Phone, ≤600px** (Main.dc.html lines 26–45, container query on the shell): the Tonight card becomes 96px + 1fr, the
picture 96×72, the bar and the actions full width under it. Columns already wrap.

**Loading** (Take 18): the page body sits in one Suspense whose fallback is the board's loading state: the same titles
(Tonight, Waiting on you, Sales, Coming up, Your page) with soft blocks (`--orbit-hairline` fill, corner 6, a 1.6s pulse,
none under `prefers-reduced-motion`) and `aria-busy="true"`. In page.tsx, not a `loading.tsx`, so the event pages that
WEB16/17 put under `[host]` don't inherit Home's skeleton.

Money: whole rupees with en-IN grouping ("₹11,063"); keep paise when not a whole rupee ("₹499.50"). Numbers and money
in Inverter with tabular figures, as the boards' `.num`. Times: "Fri 25 Dec, 7 PM" / "7:30 PM", India time
(`indiaDay` from @orbit/contract and a small clock helper).

## Writes: `console/src/app/(console)/[host]/actions.ts` ("use server")

`approveRefund(host, rid)`, `declineRefund(host, rid, reason)`, `askPayout(host, amountPaise)`, each through `call()`:
`POST /hosts/:host/refund-requests/:rid/approve` (body `{}`), `.../decline` (`{ reason }`), `POST /hosts/:host/payouts`
(`{ amountPaise }`). They're public endpoints: check `host` and `rid` are UUIDs, `reason` is 3–500 characters after trim,
`amountPaise` is a positive integer, before calling. Each returns `{ ok: true }` or `{ ok: false, message }` with the
text above. No revalidate on success (the row shows its done text; the next visit re-reads).

## Tokens

Add `amber: '#ff9f0a'` to the palette and `warn: palette.amber` to the semantic colours in tokens/src/index.ts ("a failed
action's line; text only"), so `--orbit-warn` exists; regenerate tokens.css the way the package does. No hex in Console
CSS.

## Files

- new `console/src/home.ts`: the pure parts (day word, Tonight grouping, Waiting rows, Coming up, the Sales numbers and
  lines, money and time words).
- new `console/src/home.test.ts`.
- `console/src/app/(console)/[host]/page.tsx`: Admin of an event host → Home; others keep the WEB14 header.
- new `console/src/app/(console)/[host]/home.tsx` (server parts), `waiting.tsx` and `sales.tsx` (client),
  `home.module.css`, `actions.ts`.
- `tokens/src/index.ts` (+ its generated css).

## Tests (console/src/home.test.ts)

- Waiting on you: an Orbit-decided ask, an answered one and one past `hostUntil` are out; the payout row is out with no
  verified account, with an ask open, or with nothing ready; one event vs several in its line.
- A new host's lines: "No tickets sold yet", no change pill, no chart; vs a host with older sales.
- The change: +18%, −5%, none when the range before is 0.
- Tonight: 24h before, 3h after the end, Tonight vs Today vs Tomorrow at 4:59 PM / 5 PM / 12:30 AM.
- Coming up: Tonight's events out, drafts without a date last, three at most.
- Money words: ₹11,063, ₹499.50.

## Done

`pnpm typecheck`, `pnpm --filter @orbit/console test`, lint and build pass. In the browser against the local API, as an
event host's Admin, at 1440 and 390: the normal state matches Main.dc.html; a new host matches HomeNew; Approve that
fails shows the amber line and the row stays; Decline needs a reason; Request asks for the ready amount.
