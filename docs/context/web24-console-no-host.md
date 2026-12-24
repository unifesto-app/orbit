# WEB24: Console, no host yet, and the request to host (plan F42, B47; Take 16)

The page for someone signed in on no host (NoHost.dc.html, with NoHostChecking and NoHostChanges: the same board at
`state` invite | checking | changes) and the request form on one page (HostRequest.dc.html). Boards:
docs/context/artifacts/console-canvas/indigo/project (main checkout). Every route exists: GET /me/invites,
POST /invites/:id/accept, GET /me/event-request, POST /event-requests, PATCH and DELETE /me/event-request
(`NewEventRequest`, `EventRequest`, contract/src/requests.ts). **No API or contract change**, at the price of the
board lines corrected below. Event Partner already ships this flow (host/src/app/welcome.tsx, request.tsx, rules in
host/src/launch/request.ts); where the board is silent its words and rules are used.

## What's there today (WEB14, WEB23a)

- **`/`** (`(console)/page.tsx:17`): with a host, redirects to `defaultHost`; with none, an h1 "Home" and one grey
  line. **Replaced**: with none, redirects to `/start`.
- **Nav** (`nav.ts:43`): no host → Home (`/`) and Inbox, as the board. Home's href becomes `/start`, not exact, so it
  stays current on the form.
- **Invites**: `inbox/invites.tsx` + `acceptInvite` (WEB23a) draw the rows with Accept. **Reused**, with three props.
- **The request**: nothing in the Console. **New.** The website has no request form either (web/src: none).

## Who sees it

Everyone signed in may open `/start` and `/start/request`: both are the account's, not a host's. Someone on no team
lands there from `/`. Someone already on a team (a Crew who wants a host of their own) is sent to their host by `/`
and reaches `/start` only by its address (call 5).

## Calls made here (the board against the API)

- **Invite line.** Board: "Admin · from Sana Rao · ends Fri 18 Dec". GET /me/invites sends neither who nor a date
  (api/src/roles/routes.ts:259–276), so the line is the role alone, as the Inbox's `inviteLine`: "Admin", "Desk",
  "Event lead on <event>", "Crew on <event>" (`?events=1`).
- **After Accept.** Board: "You're an Admin now" + **Open Punchline**. False for an Admin and an Event lead: they
  wait for the one who invited them (routes.ts:281–349, `status: "accepted"`), and hold no seat to open. Corrected:
  `accepted` → "Accepted. The Admin who invited you confirms it's you, then you're in." and no pill; `started` (Desk,
  Crew) → "You're in." + **Open <host>** → `/<hostId>`. An invite read back with `accepted: true` shows the first line.
- **Not now** hides the row for this visit only (no decline route for a team invite; Event Partner does the same,
  welcome.tsx:198). It is back on the next load, and stays in the Inbox.
- **See request is read-only.** PATCH takes a request only at `changes` (api/src/hosts/requests.ts:79–87, else 409
  `notChanges`). At Checking the page shows what was sent as rows, with "Orbit is checking it, usually within a day."
  and no Send.
- **Sent time.** "Sent today, 11:05 AM" reads `updatedAt` while Checking (a re-send moves it) and `createdAt` after
  Orbit's answer, as Event Partner (welcome.tsx:244). Orbit's note time is `decidedAt`: the board's "Orbit, today,
  2:40 PM" is true as drawn.
- **Declined** (not drawn; the API returns the latest request whatever became of it, requests.ts:73). As Event
  Partner's `requestCard`: h2 "Your last request", the name, a grey dot "Not approved", Orbit's note and its time,
  **Start a new request**, no Withdraw, and no Host on Orbit section. **Withdrawn**, **approved** or none: Host on Orbit.
- **Kind is a select** on the board (12 options = `HOST_KINDS`, contract/src/roles.ts:57), not chips. Kept native.
- **City** is free text on the board; the contract takes only a city from the list (`CityName`, roles.ts:103). The
  Host page's field is reused: `<input list>` over `CITY_NAMES` (hostpage.ts:80), "Pick a city from the list".
- **Name** runs to 100 (`RequestHost`, requests.ts:14), not the board's 80, and one letter is enough.
- **People expected.** The contract takes 1 to 1,000,000 (requests.ts:27); the board's check lets 0 and 9,999,999
  through. The check is the contract's; the board's line stays: "People expected is a number, like 150."
- **Category and Tickets** come unpicked and Free (the board's Comedy and Paid are its sample). Category is needed
  (`RequestEvent.category`, requests.ts:23), so Send request stays off until one is picked.
- **Day and Starts at** are India time: `fromBox(day + "T" + time)` (contract/src/ist.ts:10) → `startsAt`. The Day
  field's `min` is today in India. A time gone by: "That time has passed. Pick a time that's still ahead."
- **Venue and Performer** may send no event (`NO_EVENT_KINDS`, requests.ts:32). Not drawn (the board's note says a
  Venue "asks for its place instead", which no request field holds). With either kind a glass pill **Skip, no event
  yet** (`aria-pressed`) sits under the h2 "Your first event", hides its fields and sends `event: null` (call 2).
- **No pictures.** The request has no logo or poster field; the 3:4 / 4:3 question doesn't come up here.
- **"You hear by · Notification and email"** is true (`eventRequestAnswered`, contract/src/notifications.ts:133). A
  Venue's answer lands in the Play Partner inbox (notifications.ts:247), which the Console Inbox doesn't read for
  someone with no seat; `/start` itself shows the answer, so nothing is lost.
- **Nothing kept between visits.** Event Partner keeps a half-typed draft on the phone; here a reload starts the form
  again (a refused send keeps what's typed). ponytail: add sessionStorage if hosts ask.

## Reads (server, in parallel; each page starts from `me()`)

- **`/start`**: `me()`, GET /me/invites?events=1, GET /me/event-request (→ `EventRequest | null`).
- **`/start/request`**: `me()`, GET /me/event-request.

`me()` failing → the h1 and "This didn't load. Reload to try again." (`role="alert"`). Invites or the request failing
→ the same line in its own section; the rest draws. A failed request read shows neither the request nor Host on Orbit.

## No host yet: `/start` (NoHost.dc.html)

h1 "Hi, Kabir" (the first word of the name; "Hi" with none).

**Waiting for you** (only with invites not hidden): `Invites` with `title="Waiting for you"`, `dismiss` (Not now, a
quiet pill before Accept) and `open` (the Open <host> link after `started`). Refused → the API's message in
`--orbit-warn`: `notFound`, `notWaiting`, `inviteLapsed`, `leaving`, `hostClosed`, `onTeam`, `eventOver`,
`eventCancelled`, and `reviewAccount` ("This is a demo account for app review, so it can't join a team.").

**Your request** (`open`, `changes`; "Your last request" for `declined`):
- The host's name, then the dot and word: **Checking** (a hollow grey ring), **Changes asked** (`--orbit-warn`),
  **Not approved** (grey). The word is text, never colour alone.
- One grey line through `Figs`: "College club · Freshers Open Mic, Sat 16 Jan · Sent today, 11:05 AM" (kind · title,
  its day · sent; no event → kind · sent; an earlier day → "Sent Thu 10 Dec, 11:05 AM").
- With a note (`changes`, `declined`), `role="status"`: the dot, the note at 600, "Orbit, today, 2:40 PM", and
  **Edit request** (changes) → `/start/request`.
- Pills: **See request** (Checking) → `/start/request`; **Withdraw** → "Withdraw? Click again" for 3 seconds, then
  DELETE (a second click inside 400 ms is the same click). While sending: "Withdrawing…". Done → the page reads again
  and focus lands on the h2 "Host on Orbit". 404 (already answered) → read again, no message. Else "Couldn't withdraw.
  Try again." (`role="alert"`).

**Host on Orbit** (no request, or withdrawn or approved): "Orbit checks it, usually within a day." **Start a
request** → `/start/request`.

## The request: `/start/request` (HostRequest.dc.html)

Back (to `/start`, `aria-label` "Back to Home") beside the h1 **Host on Orbit** ("Your request" when read-only).

By the latest request: `open` → read-only rows; `changes` → the form filled from it, sent as PATCH, with Orbit's note
on top; anything else → the blank form (City starts empty), sent as POST.

**Your host**: Name (max 100, placeholder "Your club or group"); Kind (select); City (the list); About, optional (max
2000, "What you put on, and for whom").
**Your first event**: Name (→ `title`, max 120, "Its name"); Category (ten pills from `categories`, one pressed);
Day; Starts at; Where, optional (→ `venue`, max 120); Tickets (Paid / Free); People expected, optional
(`inputmode="numeric"`).
**Aside** (under the form at 390): "Orbit checks it" · "Usually within a day"; "You hear by" · "Notification and
email" (label left, value right); **Send request** (glass pill; off with `aria-disabled` until `NewEventRequest`
parses and the start is ahead; "Sending…" while it goes).

Sent → revalidate, `redirect("/start")`, which shows Checking. Refused, `role="alert"` by the button, in Event
Partner's words (`errorText`):

| Code | Says |
| --- | --- |
| 400 `invalid` | "Check what you typed and try again." |
| 400 `past` | "That time has passed. Pick a time that's still ahead." |
| 409 `requestOpen` (POST) | "You already have a request with Orbit. One at a time: edit or withdraw that one first." |
| 409 `notChanges` (PATCH) | "Orbit is already checking this request, so it can't be edited now." |
| 429 `tooMany` (5 a day) | "You can send five requests a day. Try again tomorrow." |
| offline, server | the API's message |

## What runs, and what can't be undone

| Action | Call | Body | Undone by |
| --- | --- | --- | --- |
| Accept | POST /invites/:id/accept | `{}` | Leave, on Account (host seats) |
| Send | POST /event-requests → 201 `EventRequest` | `{ host: { name, kind, city, about \| null }, event: { title, category, startsAt, venue \| null, paid, expectedSize \| null } \| null }` | Withdraw; tells HQ's Hosts staff |
| Send again | PATCH /me/event-request → `open`, note cleared | the whole request again | Withdraw |
| Withdraw | DELETE /me/event-request → `withdrawn` | none | **nothing**; a new request (counts in the 5 a day): two clicks |

## Writes ("use server", `start/actions.ts`)

`sendRequest(input)`: parsed by `requestBody` (below); reads GET /me/event-request and PATCHes when it stands at
`changes`, else POSTs; never trusts the browser for which. `withdrawRequest()`. Accept is the Inbox's `acceptInvite`.
Each returns `{ ok: true }` or `{ ok: false, message, code? }`.

## Files

- new `console/src/start.ts`, `start.test.ts`: `viewOf(request)` (start | checking | changes | declined), the card's
  words, dot and pills, `requestLine`, `sentLabel`, `noteTime`, `draftOf(request)`, `requestBody(draft)` (trim, blank
  → null, `fromBox`, then `NewEventRequest`), `whyOff(draft, now)`, `canSkip(kind)`, `errorText`, `greeting(name)`.
- new `console/src/app/(console)/start/page.tsx`, `request.tsx` (the card and Withdraw, client), `actions.ts`,
  `start.module.css`.
- new `console/src/app/(console)/start/request/page.tsx`, `form.tsx` (client; the draft re-synced in render, as WEB22).
- `console/src/app/(console)/page.tsx`: no host → `redirect("/start")`.
- `console/src/nav.ts`, `nav.test.ts`: no host → Home at `/start`.
- `console/src/app/(console)/inbox/invites.tsx`: `title`, `dismiss`, `open` props; the Inbox passes none and is unchanged.
- `console/src/hostpage.ts`: nothing; `CITY_NAMES` is imported from it.

House rules as WEB22 and WEB23: `--orbit-*` only (the amber dot is `--orbit-warn`, the lilac monogram the Inbox's
`mark`), figures through `Figs`, open sections (no card, no card in card, no icon in a row), no eyebrow (the aside's
rows are label left, value right), glass pills, 390 wide, every label tied to its input, pill groups as
`role="radiogroup"`.

## Tests (`start.test.ts`; `nav.test.ts` gains one)

- Each state picks its view: null and withdrawn and approved → start; open → checking; changes; declined.
- An open request hides Host on Orbit; so do changes and declined; withdrawn brings it back.
- Pills: checking → See request + Withdraw; changes → Edit request + Withdraw; declined → Start a new request alone.
- The line: with and without an event; sent today against an earlier day across the India midnight; `updatedAt` while
  checking, `createdAt` after an answer.
- `requestBody`: blank About, Where and People → null; day + time → `+05:30`; a city off the list, no category, 0 and
  1,000,001 people → null; a College with no event → null; a Venue with Skip → `event: null`.
- `whyOff`: a past start; "People expected is a number, like 150." for "12a".
- `errorText`: each code in the table.
- `navFor(null)`: Home at `/start`, current on `/start/request`.

## Done

Types, the Console tests, lint and build pass. In the browser on a production build against a local API with seeded
data, at 1440 and 390: an account on no host lands on `/start`; an Admin invite accepts to the waiting line, a Desk
invite to "You're in." and Open; Not now hides a row and a reload brings it back; a request sends and shows Checking,
and shows in HQ's Requests; See request is read-only; HQ asks for changes and the note, its time and Edit request
show; the edit sends and it's Checking again; Withdraw takes two clicks and Host on Orbit returns; a sixth send in a
day and a past start each say their line; HQ approves and `/` opens the new host.

## Calls for the owner (defaults taken unless told otherwise)

1. **The invite's "from Sana Rao · ends Fri 18 Dec"** needs GET /me/invites to send the adder's name and the date.
   Default: the role alone now (as the Inbox, WEB23 call 2); one later API slice gives both pages the full line.
2. **Venue and Performer with no event.** Default: the pill "Skip, no event yet", as Event Partner. Or leave the
   event section out for a Venue altogether, as Play Partner.
3. **Declined** has no board. Default: Event Partner's approved card in the house look, no take first.
4. **"Paid tickets go on sale once payments open on Orbit."** Event Partner shows it under a Paid request
   (request.tsx:308). Default: left out here (less text, and it may no longer be true); say if it should show.
5. **Someone on a team who wants a host of their own** has no link to `/start`. Default: none (the address works);
   or a "Host on Orbit" row at the foot of the host switcher.
6. **A half-typed request** is lost on reload. Default: accepted; or keep it in sessionStorage.

## Checked against the API (24 Dec 2026)

Routes, statuses, codes and limits above match api/src/hosts/requests.ts and contract/src/requests.ts on main: POST
/event-requests (429 `tooMany` at 5 a day, 409 `requestOpen`, 400 `past`), GET /me/event-request (the latest, whatever
its status), PATCH only at `changes` (409 `notChanges`), DELETE only while waiting (404 otherwise), `NO_EVENT_KINDS`
venue and performer, `expectedSize` 1 to 1,000,000, name 1 to 100. Built with the six defaults.
