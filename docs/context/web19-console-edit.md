# WEB19: Console, New event, Edit, Cancel, and an event's performers (plan F42, B42; PM H5.9, H4.3; Takes 4, 13, 21)

New event on one field (NewEvent.dc.html), and Edit as one long page with a side checklist (EditEvent.dc.html; EditPublished, EditCancel, EditCancelled are the same board at `mode` and `cancel`; EditVenue, EditVenueAsked, EditVenueHeld, EditVenueNo are its Where section at `step`). Boards: /Users/abhinavtej/Startups/orbit/docs/context/artifacts/console-canvas/indigo/project. Every route exists (api/src/events/routes.ts; contract/src/events.ts, people.ts). **No API or contract change**, at the price of the board lines corrected below. Event Partner ships both (host/src/app/new.tsx, edit.tsx, cancel.tsx; rules in host/src/launch/editor.ts, acts.ts, cancel.ts): its words and rules are used where the board is silent.

Not here: EditCancelFee and EditCancelledFee's two fee lines (API2/B50, not built); Repeats (EditRepeat, WEB26: its chips go in Basics under How long, on a draft only, and Publish becomes "Publish 12 dates").

## What's there today

- **Events** (`console/src/app/(console)/[host]/events/list.tsx:26`, `Header`): no New event pill; every row links `/events/<id>` (list.tsx:131). Drafts have no Continue (WEB16 left both for this slice).
- **`/events/[id]`** (`(console)/events/[id]/page.tsx`): the old messages page. WEB17 moves it under the host. No Edit link.
- **Home** (`[host]/home.tsx:66,141`): Coming up rows and Announce link `/events/<id>`; no New event.
- **Uploads**: `uploadPicture` (`[host]/page-settings/actions.ts:26`), `pictureProblem` and `PICTURE_TYPES` (`hostpage.ts:90-97`), 6 MB Server Action limit (`console/next.config.ts`). Reused as they are.
- **New event, Edit, Cancel, acts, the venue ask**: nothing in the Console. **New.**

## Who sees it

An Admin of an event host: `eventAdmin(team)` (`nav.ts:35`), as Events; anyone else gets Page not found. The API agrees (`adminOfEvent`, routes.ts:196: an Admin of the event's host, else 404). Edit also checks `event.hostId === host` from the address, else Page not found. An Event lead can't edit (API1/B11 not built).

## Calls made here (the board against the API)

- **Pictures are the other way round.** Board: "Picture · 4:3 · needed to publish", "Poster · 3:4 · optional". The API needs the 3:4 poster to publish (`if (!e.poster) missing.push("poster")`, routes.ts:80) and takes the 4:3 as optional (PUT /events/:id/wide, routes.ts:737; DELETE, 742). The web shows the 4:3, else the poster letterboxed (web/src/app/cards.tsx:14-19); the app shows the poster. So the page asks for both and says which is which: **Poster** "3:4 · needed to publish" and **Picture** "4:3 · optional, what the web shows". The 4:3 tile stays first, as drawn. Checklist row "Poster": "Add a 3:4 poster." Event Partner says the same (host/src/app/edit.tsx:369-371). Call 1.
- **No cropping.** A wrong shape is refused in words ("That image isn't 3:4. Make it 900 × 1200.", routes.ts:705-707); JPG, PNG, WebP up to 5 MB; 600 wide at least for the poster, 800 for the 4:3 (api/src/media.ts:96). One grey line under the tiles, the Host page's: "Orbit never crops: a picture in another shape is turned away."
- **The checklist is the API's `missing`**, never worked out in the browser: the draft's row in GET /hosts/:id/events (`missing`, routes.ts:402-405), in `PUBLISH_MISSING`'s order (contract/src/events.ts:296), and Publish's own 409 `notReady` `{ missing }` (routes.ts:564). Five rows as drawn; the sixth value `venue` folds into Where, as EditVenue draws it. Unsaved changes don't move it: Publish is off with "Save your changes first."
- **"Orbit doesn't tell ticket holders yet, so tell them yourself"** is false: every holder is told with the reason (`tellHolders`, routes.ts:161-185, called at 606-609). Both lines become "Every ticket holder is told, with your reason. This can't be undone." The field's label "Reason, kept on the event" becomes "Reason, sent to every ticket holder" (max 500, `CancelEvent`).
- **The Cancel statement, without the fee lines.** From GET /events/:id/stats (`paid` and `types`, api/src/events/stats.ts:69-104), in Event Partner's shape (`buyersGroup`, host/src/launch/cancel.ts:24-33). Exactly these rows:
  - "Tickets cancelled" · the sum of `types[].sold` (free ones too). No "In 11 bookings": the API sends no booking count.
  - "Ticket prices back" · `paid.pricesPaise` · note "18 tickets" (`paid.tickets`). No "18 × ₹199": types differ in price.
  - "Buyer fee back" · `paid.buyerFeesPaise` · note "Paid on top". Only when above 0. Not "from Orbit": Q1 makes that false once B50 lands.
  - "Buyers get back" (total) · `paid.backPaise` · note "Every ticket in full".
  - No "Your earnings from it" row and no second group at all: that is API2/B50 + B52.
  - `backPaise` 0 (a free event): "Tickets cancelled" alone and "Nothing was paid, so nothing goes back."
  Holders get everything back: the price and the fee they paid on top (`cancelling`, routes.ts:125-142, `refundPaid` in full).
- **The cancelled state's money line** ("₹3,761.10 is going back to the buyers of 18 tickets") is drawn from the stats read before the cancel, so it shows only in the visit that cancelled. After a cancel `paid` and `sold` are 0 (stats.ts reads confirmed bookings and paid payments only). On a later open: "Cancelled Sun 13 Dec, 4:20 PM" (`cancelledAt`) and the reason (`cancelReason`), no money line. The aside's "Cancelled · 18 tickets refunded" becomes "Cancelled" on a later open. "Your earnings from it · −₹179.10" (EditCancelledFee) is not built.
- **Cancel shows** on a published event that hasn't ended (`canCancel`, host/src/launch/cancel.ts:60; the API: 409 `notNow`, 409 `ended`, routes.ts:143-144). The board shows it on every published one.
- **Details are the category's own** (`DETAIL_KEYS`, contract/src/events.ts:107): comedy: Language, Seating; jams: Playing, Bring, There already; hackathons: Smallest team, Biggest team, Tracks, Prizes, Rounds, Judged on ("Name | brief" lines); fests: Kind of fest, What's on. Labels and placeholders are Event Partner's (host/src/app/edit.tsx:45-57). The board's jam shows comedy's two as well, and "Good to know", which no field holds; EditVenue's Distance, Pace, Meet at and After don't exist. Any other category shows Age alone; a meetup also "Let checked-in guests meet" (`inRoom`; locked once started, 409 `started`). The h2 is "Details" (the board's "for a jam" only when the category has fields: "Details for a jam" reads oddly for ten categories).
- **City** is free text on the board; the contract takes the city list (`Place.city`, `CityName`). `<input list>` over `CITY_NAMES` (hostpage.ts:80). **A place saves whole**: Venue, Address, Area and City, or none ("Add the venue, address, area and city, or none of them.", editor.ts `placeHalf`).
- **How long**: the six chips are `LASTS`. An event whose length isn't one of them (made in Galaxy, 90 min) shows a seventh pressed chip with its length ("1 hr 30 min") and keeps its end unless a chip is picked. Day and Starts at are India time (`toBox`, `fromBox`, contract/src/ist.ts:7-10).
- **With.** "They show on the event page, and the event shows on theirs." The second half is false (GET /public/hosts/:slug/events lists the host's own events, api/src/events/public.ts:309-325). Line: "They show on the event page." The board draws the search alone; the list under it is Event Partner's (acts.ts): each act a row with Remove, in order, up to 10; a hidden one reads "Hidden · Not public now". Locked once the event has started (409 `started`, routes.ts:875): rows only, no search.
- **Venue ask (API3/B51, built: PUT and DELETE /events/:id/venue-ask, routes.ts:621-680; `venueAsk` on `TeamEvent`).**
  - Finding the venue: no venue search for hosts. GET /public/places (public.ts:223; every public live venue, 100 at most, with `area`) is read once on open and matched in the browser against the typed Venue name: "Kickoff Arena · Gachibowli, Hyderabad · on Orbit". ponytail: 100 venues, no paging; a search route when there are more.
  - What you need: the venue's units from GET /public/venues/:hostId/slots?day= (api/src/slots/routes.ts:828) through the contract's `venueUnits`. The free line ("Both pitches are free then.", "Box cricket is booked from 7 AM then.") comes from its `free` steps, and only when the event's day is in the next 14 (else 400 `badDay`: no free line; the ask itself still checks, 409 `taken` "… taken then. Pick other hours or fewer.").
  - Only a draft asks or withdraws (409 `notDraft`). The ask needs saved hours (409 `noTime`): with unsaved changes the pill is off, "Save your changes first."
  - Asking fills the event's place from the venue (routes.ts:649-653): the page reads again and the four fields show it.
  - **Held, on a draft**: "Change the day or hours and you ask again." is true (PATCH ends the ask, routes.ts:441-496). **Held, once published**: the day, hours and place can't change (409 `venueHeld`) and the ask can't be withdrawn; the line is the API's: "Kickoff Arena is holding these hours for your guests, so the day, hours and place can't change." and those fields are read-only.
  - `withdrawn`, `ended` and none all show the ask form (when the Venue matches an Orbit venue). A decline's reason isn't on `VenueAsk` (it goes in the notice), as drawn.
  - The board's Inbox count after a yes or no is true (`venueAccepted`, `venueDeclined`, contract/src/notifications.ts:220-221).
- **Ticket form.** Price is whole rupees typed, sent as paise (`paiseOf`: blank or 0 is free, ₹1 at least, ₹10,00,000 at most). How many blank is no limit. "Sales open now and close at the start. Change that after adding it." is dropped: nothing closes sales at the start, and the sales window is WEB17's Tickets tab. Once booked: the price is locked (409 `hasBookings`), the count can't go under what's sold (409 `belowTaken`), the type can't be removed; a published event keeps one (409 `lastTicket`); 20 at most; all locked once ended. The API's message shows.
- **The fee line**: "5% from buyers, 0% from you" or "3% from buyers, 2% from you", plus "included in the price" when `feeIncluded`, from GET /hosts/:id/money (`plan`, `feeIncluded`) through `planLabel` (money.ts:196). "Change in Money" → `/<host>/money`.
- **Title 1 to 120**; the draft's link is made by the API from the name (`slugFor`, routes.ts:123). Event Partner's category on New (from the host's kind, `firstCategory`, editor.ts:262) isn't drawn on NewEvent: the draft is made from the name alone and Category is the first thing on Edit.
- **A date change on a published event.** PATCH allows it (rules.ts:29-47) and nobody is told (`eventChanged` is never sent, EVENT17). Edit allows it, as the API and Event Partner do, behind one more step when tickets are sold and the day, time or place changed: Save changes turns to "18 tickets are sold. Orbit doesn't tell ticket holders about a new day, time or place. Message them." with **Keep as it was** and **Save anyway**; after saving, a link "Message ticket holders" → `/events/<id>`. Call 2. Still refused by the API, in its words: an end moved earlier once anyone paid (409 `endLocked`), an end in the past (400 `endInPast`), anything once ended (409 `ended`).
- **Left as stored, not on the board**: online and its link, the event's link, Public or Link only, agenda, FAQ, terms, vibes, time zone. Save sends only changed keys (`bodyOf`), so none is touched. An online-only event's Where row reads "Online". Call 3.
- **No draft delete**: no route. At 50 drafts New event says the API's line (409 `tooManyDrafts`).
- **"See it as people will"**: published → `https://heyorbit.in/event/<slug>`, new tab. A draft has no public page: the link is left out.

## Reads (server, on open only, in parallel; each page starts from `me()`)

- **`/<host>/events/new`**: `me()`, GET /hosts/:id/events (for "Or copy one"; failing hides that section).
- **`/<host>/events/<id>/edit`**: `me()`, GET /events/:id (`TeamEvent`), /events/:id/tickets, /events/:id/acts, /events/:id/stats, /hosts/:host/money (plan), /hosts/:host/events (the draft's `missing`; skipped unless a draft), /public/places (skipped unless a draft).
- By action, not on open: the venue's units (`venueUnits` action, on picking a match or opening an event whose place matches one) and the With search (GET /public/search?q=, 2 letters at least, after a 300 ms pause; this is the one read that follows typing).

`isUuid` on host and id before any path. The event 404 → Page not found. The event failing → h1 "Edit event" and "This didn't load. Reload to try again." (`role="alert"`). Any other read failing → that line in its own section; the rest draws. Stats failing: Cancel shows "Couldn't load what goes back." and no Cancel pill. `missing` failing: no checklist, Publish still works (its 409 fills the list).

## New event: `/<host>/events/new` (NewEvent.dc.html)

Back (`aria-label` "Back to Events") beside the h1 **New event**.
- **Title** (label tied; max 120; placeholder "Open Mic Friday"), then "Name it first. Everything else can come later."
- **Make the draft** (glass pill; off with `aria-disabled` till a letter is typed; "Making…"; a second click makes no second draft). Done → `redirect` to its Edit. Refused → the API's message, `role="alert"`: 409 `tooManyDrafts`, 409 `hostClosed`.
- **Or copy one** (with events to copy): the host's latest 3 from upcoming and past, each a row "Title · Fri 4 Dec" → POST /events/:id/copy → its Edit. Under them: "Copies the page and tickets. You pick the date." Call 4.

## Edit: `/<host>/events/<id>/edit` (EditEvent.dc.html)

Header: Back to Events, h1 the title, then the dot and word: **Draft** (hollow ring), **Published** (lilac), **Cancelled** (grey); the word is text, never colour alone. Two columns; the aside goes under the form at 390 and its Save pill sticks to the bottom.

Cancelled or ended: the form is read-only (`fieldset disabled`); cancelled shows no Save and no pills (PATCH 409 `cancelled`); ended keeps About, Details and Age editable (rules.ts:36: only date, place and tickets lock).

1. **Basics**: Title; Category (ten pills from `categories`, `role="radiogroup"`; a published event can't clear it); Day (`min` today in India on a draft); Starts at; How long (six pills). *WEB26's Repeats goes here.*
2. **Where**: Venue, Address, Area, City; the Orbit venue match row and the ask block (below); About (max 5000, "What happens, who it's for").
3. **Details** ("optional" after the h2): the category's fields; Age (None, 18+, 21+).
4. **Pictures**: two tiles, each Add or Change, sent at once (no Save); the 4:3 also Remove. Refused → the API's words under the tile.
5. **Tickets**: "No ticket types yet." or rows "General · ₹199" / "60 tickets · up to 10 a booking" with Edit; **Add a ticket type** opens the form inline (Name max 60; Price in ₹, 0 for free; How many, "No limit"; Most in one booking 1 to 10; Note, optional, max 200, "One ticket covers four people") with **Add** / **Not now**; Edit opens the same form filled, with **Save**, **Remove** ("Remove? Click again", 3 s) and **Not now**. Each writes at once.
6. **With** ("optional"): rows, then "Find a host on Orbit" (`type="search"`, "A performer, a band, another host"); results as rows with **Add** (not the event's own host, not one already on); "They show on the event page." Each add or remove sends the whole list (PUT). Refused: 409 `stale` "This changed since you opened it. Reload and try again.", `ownAct`, `noHost`, `actHidden`, `started`, in the API's words.
7. **Orbit's fee on paid tickets**: the plan line, "<Host>'s plan for every event. Free tickets pay nothing.", **Change in Money**.
8. **Cancel event** (published, not ended; or cancelled):
   - Start: Reason field, "Its bookings are cancelled. Every ticket holder is told, with your reason. This can't be undone.", **Cancel event** (off till a reason is typed).
   - Confirm: "Cancel Sunday Jam, Sun 13 Dec?", the statement above, the same line, **Keep event** and **Cancel Sunday Jam** ("Cancelling…"). Focus moves to the question.
   - Done (`role="status"`): "Cancelled today, 4:20 PM", "₹3,761.10 is going back to the buyers of 18 tickets." (this visit only; "18 tickets cancelled." when nothing was paid), then "Reason, sent to every ticket holder" and the reason.
   - Refused → the API's message and the event read again (it may have gone already): 409 `notNow`, 409 `ended`.

**Venue ask block** (a draft whose Venue matches an Orbit venue), by `venueAsk.status`:
- none, `withdrawn`, `ended`: "Ask Kickoff Arena to hold it" · "Players can't book what they hold for you."; What you need (unit pills, `aria-pressed`, many); the hours row "Sun 20 Dec, 6 to 8 AM" + the free line + "From Basics"; Note, optional (max 300); **Ask Kickoff Arena** (off with no unit, no saved hours, or unsaved changes).
- `asked` (`role="status"`): "Waiting for Kickoff Arena" · "Both pitches · Sun 20 Dec, 6 to 8 AM · asked today, 4:20 PM"; **Withdraw** → "Withdraw the ask?" **Keep it** / **Withdraw**.
- `held`: "Kickoff Arena is holding both pitches" · "Sun 20 Dec, 6 to 8 AM · yes today, 5:02 PM" (`answeredAt`); draft: "Change the day or hours and you ask again."; published: the API's `venueHeld` line, fields read-only.
- `declined`: "Kickoff Arena can't hold it" · "Said no today, 5:02 PM. Ask for other hours, or pick another place."; **Ask again** (shows the form).
- Refused → the API's message: `noTime`, `started`, `notVenue`, `venueClosed`, `badUnits`, `held`, `taken`, 429 `tooMany` (10 an hour).

**Aside**
- Draft: h2 "Before it can go out" / "Ready to go out"; five rows, a filled or hollow dot (`aria-hidden`) with the label and a note, and "Done" or "Needed" for screen readers:

| Row | Done | Needed (`missing`) |
| --- | --- | --- |
| Category | its label | `category`: "Pick a category." |
| When | "Sun 13 Dec, 6 to 9 PM" | `when`: "Pick a day and time." / date gone: "The date has passed. Pick a new one." |
| Where | "Blue Door Café, Jubilee Hills" / "Online" / "Kickoff Arena, holding both pitches" | `where`: "Add a place." · `venue`: "Ask Kickoff Arena to hold it." / "Waiting for Kickoff Arena" / "Kickoff Arena said no" |
| Poster | "Added" | `poster`: "Add a 3:4 poster." |
| Tickets | "General · ₹199, Student · Free" | `tickets`: "Add at least one ticket type." |

  **Publish** (glass pill; off while anything is missing or unsaved; "Publishing…"). 409 `notReady` → the list redraws from its `missing`, focus on the h2. Done → "Published. It's on Orbit now." and the page reads again. A public event tells followers (routes.ts:568); the pill needs no second click: it can be cancelled, not unpublished, so the line under it says "Publishing can't be undone: after it you cancel." 
- Published: "Published · 18 of 60 sold" (stats; "18 sold" with no limit) and the link `heyorbit.in/event/<slug>`.
- **Save draft** / **Save changes** (off till something changed and it parses; "Saving…"; the why-not line beside it: `saveProblem`'s words). Saved → the page reads again, "Saved." (`role="status"`).
- **See it as people will** (published only).

## What runs, and what can't be undone

| Action | Call | Body | Undone by |
| --- | --- | --- | --- |
| Make the draft | POST /hosts/:id/events → 201 `TeamEvent` | `{ title }` | nothing (no delete); it stays a draft |
| Copy | POST /events/:id/copy | none | the same |
| Save | PATCH /events/:id | changed keys only (`bodyOf`) | saving again; a moved date on a sold event tells nobody: one more step |
| Add / change a picture | PUT /events/:id/poster, /wide | multipart `image` | another upload; the old file is gone |
| Remove the 4:3 | DELETE /events/:id/wide | none | uploading again |
| Ticket add / edit / remove | POST, PATCH, DELETE /events/:id/tickets[/:ticketId] | `ticketBody` | edit back; Remove takes two clicks |
| With | PUT /events/:id/acts | `{ shown, hostIds }` | the list again, till it starts |
| Ask a venue | PUT /events/:id/venue-ask | `{ venueHostId, unitIds, note? }` | Withdraw; tells the venue's Admins; fills the place |
| Withdraw | DELETE /events/:id/venue-ask | none | asking again: one confirm |
| Publish | POST /events/:id/publish | `{}` | **nothing** but Cancel; tells followers |
| Cancel | POST /events/:id/cancel | `{ reason }` | **nothing**: bookings cancelled, every paid ticket refunded in full, every holder told. Reason, then a confirm step |

## Writes ("use server", `[host]/events/actions.ts`)

`makeDraft(host, title)`, `copyEvent(host, eventId)` (both `redirect` to Edit), `saveEvent(id, changes)` (parsed by `EditEvent` after `editKeys` keeps this page's keys), `uploadEventPicture(id, which, form)` (`pictureProblem` first), `removeWide(id)`, `addTicket(id, draft)`, `editTicket(id, ticketId, changes)`, `removeTicket(id, ticketId)`, `setActs(id, shown, hostIds)`, `findHosts(q)`, `venueUnits(venueHostId, day)`, `askVenue(id, body)`, `withdrawAsk(id)`, `publishEvent(id)` (→ `{ ok: false, message, missing? }`), `cancelEvent(id, reason)`. Every id through `isUuid`; every body through the contract's own schema (`NewEvent`, `EditEvent`, `NewTicketType`, `EditTicketType`, `SetEventActs`, `AskVenue`, `CancelEvent`). Each returns `{ ok: true } | { ok: false, message, error? }` with the API's message, and on done `revalidatePath` for the Edit page and `/<host>/events`.

## Files

- new `console/src/edit.ts`, `edit.test.ts`, pure. Ported from host/src/launch/editor.ts, acts.ts and cancel.ts (the Console can't import the app's package): `Form`, `formOf`, `detailsOf`, `detailsProblem`, `placeHalf`, `bodyOf`, `saveProblem`, `LASTS`, `lastsLabel`, `paiseOf`, `quantityOf`, `ticketBody`, `ticketRow`, `copyWhen`; `pickable`, `actsBody`, `actName`; `buyersGroup` → `cancelRows(paid, sold)`, `canCancel`. New here: `checklist(event, missing, tickets)` (five rows from `missing`, never recomputed), `movedOnSold(body, sold)` (the extra step), `venueMatch(places, venueName)`, `askView(event)` (form | asked | held | declined), `unitsLine(units)` ("both pitches", "pitch 1 and box cricket"), `freeLine(slots, unitIds, startsAt, endsAt)`, `publishedLine(stats)`, `cancelledLine(cancelledAt, paidBefore)`, `editKeys`.
- new `console/src/app/(console)/[host]/events/new/page.tsx`, `new/form.tsx` (client).
- new `console/src/app/(console)/[host]/events/[id]/edit/page.tsx` (the reads, the gate), `form.tsx` (client: Basics, Where, Details, the aside; the draft re-synced in render, as WEB22), `pictures.tsx`, `tickets.tsx`, `acts.tsx`, `venue.tsx`, `cancel.tsx` (client, one each), `edit.module.css`.
- new `console/src/app/(console)/[host]/events/actions.ts`.
- `[host]/events/list.tsx`: `Header` gains a glass pill **New event** → `/<host>/events/new` (needs `host`); a draft's row links to its Edit and gets the **Continue** pill in its last cell (the board's). Upcoming and past rows are unchanged (`/events/<id>` till WEB17).
- `(console)/events/[id]/page.tsx`: one link "Edit event" in the header, for an Admin, → `/<hostId>/events/<id>/edit` (WEB17's Event header carries it after). Call 7.
- `[host]/home.tsx`: a draft's Coming up row links to its Edit (one line). Home's New event pill and Tonight's "Edit event" stay with WEB15's follow-up unless asked.
- `console/src/hostpage.ts`: nothing; `CITY_NAMES`, `PICTURE_TYPES`, `pictureProblem` are imported.

House rules as WEB22 to WEB24: `--orbit-*` only; figures through `Figs`; open sections, the ticket form and ask block ruled off, not boxed in a box; no icon in a row; no eyebrow ("optional" follows its h2; a tile's name sits under it); glass pills; 390 wide (the grid's pairs stack); every label tied to its input; pill groups `role="radiogroup"` or `aria-pressed`; pictures 4:3 and 3:4 only; India time; paise integers.

## Tests (`edit.test.ts`)

- `checklist`: `[]` → five done and "Ready to go out"; each `missing` value turns its own row; `venue` turns Where with the line for asked, declined and no ask; `when` with a date gone says the passed line. The rows never differ from `missing`.
- `bodyOf`: nothing changed → `{}`; a renamed title sends `title` alone; a new day moves `endsAt` with it; the same instant written `+05:30` isn't a change; half a place → `placeHalf`; a 90-minute event keeps its end.
- `detailsOf`: a jam sends style, bring, onSite only; a meetup sends none; weights not adding to 100 → the contract's line.
- `paiseOf`: "" and "0" → 0; "199" → 19900; "1.5", "abc", "10000001" → null. `quantityOf`: "" → null; "0" → NaN.
- `cancelRows`: the rows sum (prices + fee = buyers get back); no fee row at fee 0; a free event → Tickets cancelled alone; never a row about the host's earnings.
- Cancel is off with no reason or a blank one. `canCancel`: draft, ended, cancelled → false.
- `movedOnSold`: day, time or place changed with tickets sold → true; About alone, or nothing sold → false.
- `actsBody`: `shown` is the loaded list, lowercase; `pickable` drops the own host and one already on.
- `askView` for each status; `unitsLine` for one, two, and both of a pair; `freeLine` free, booked from a time, and a day past 14.
- `cancelledLine`: with the figures kept from before; without them, the day and time alone.

## Done

Types, the Console tests, lint and build pass. In the browser on a production build against a local API with seeded data, at 1440 and 390: Events shows New event; a name makes a draft and lands on Edit with five things needed; a copy lands on Edit with no date; each save, a 3:4 poster and a ticket type tick their rows; a 4:3 file as the poster is turned away in the API's words; Publish stays off with unsaved changes, then publishes and the web page opens; an act is found, added, shown on the public page, removed; a draft at a seeded Orbit venue asks, the venue's Console (or the API) says yes and Where ticks, a no shows Ask again, Withdraw takes its confirm; a published held event can't move its day; a published event with a paid booking: a new day asks the extra step and saves, an earlier end is refused in words; Cancel needs a reason, shows the statement summing to what the buyer paid, cancels, the holder's Inbox has the reason, the refund is written, and a reload shows Cancelled with the reason and no money line; a cancelled event is read-only; a venue's Admin and an address with another host's id get Page not found.

## Calls for the owner (defaults taken unless told otherwise)

1. **Which picture is needed.** Default: the page says what the API does (3:4 poster needed; 4:3 optional and what the web shows). Or one API line (`missingOf` asks for `wide` instead) and Event Partner's captions swap, as the board and the owner's 8 Dec note have it.
2. **Moving a published event's date with tickets sold.** Default: allowed, as the API and Event Partner, behind one step that says holders aren't told and links to Messages. Or locked on the web until EVENT17 tells holders.
3. **Online events, the link, Public or Link only, agenda, FAQ, terms, vibes** aren't drawn. Default: left out and kept as stored; an online-only event can't be made on the web yet. Say if "Also online" and its link should join Where (Event Partner has them).
4. **"Or copy one"** on New event isn't drawn. Default: included (B6 is built, three rows).
5. **No cropper.** Default: a wrong shape is turned away in words, as the Host page. Or a crop step in the browser (canvas), as the phone does.
6. **No way to delete a draft** (no route). Default: nothing; a 51st draft says the API's line.
7. **Edit of a published event before WEB17** has no drawn way in. Default: "Edit event" on the old `/events/<id>` page; Home's New event pill and "Edit event" on Tonight wait for a Home follow-up.
8. **The fee lines** (EditCancelFee, EditCancelledFee) wait on API2/B50 and B52. Until then Cancel says only what buyers get back, never who pays the fee.

### Critical Files for Implementation
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/api/src/events/routes.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/contract/src/events.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/host/src/launch/editor.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/host/src/launch/cancel.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/app/(console)/[host]/events/list.tsx
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/app/(console)/[host]/page-settings/actions.ts
- /Users/abhinavtej/Startups/orbit/docs/context/artifacts/console-canvas/indigo/project/EditEvent.dc.html

## Amendments, 24 Dec (Console session, after WEB17 and API2 merged)

1. **The cancel fee lines are built.** API2/B50 is on main (#434). GET /events/:id/stats `paid` now sends `earningsPaise`, `chargePaise` and `earningsAfterPaise` (contract/src/events.ts:318-333). GET /hosts/:id/money `events[]` sends `chargePaise` and `cancelledAs` (contract/src/money.ts:177-185). So EditCancelFee and EditCancelledFee are in, and the "Not here" line and call 8 above no longer hold.
   - **Confirm statement:** the buyers group as before, then a second group drawn from the board's "from your earnings" rows (EditEvent.dc.html `cxRows`, `hostPays`), all read from `paid`:
     - "Earned from it" · `earningsPaise`;
     - "Ticket prices back" · −`pricesPaise`;
     - "Buyer fee" · −`buyerFeesPaise`, note "<plan %> · from your earnings" (only above 0);
     - "Your earnings from it" · `earningsAfterPaise`, note "Taken from your next payouts" when below 0 (with a link to `/<host>/money`), the total row.
     - `cancelRows` must prove that earningsPaise − pricesPaise − buyerFeesPaise = earningsAfterPaise for its inputs. If the API's own figures don't add up that way (commission on an included fee, a partial refund), show the API's `earningsAfterPaise` and the rows it can justify; never a row that makes the sum wrong. Say what you found in the report.
     - When `paid` lacks the B50 fields (an older API), the second group is left out.
   - **The cancelled state on a later open:** "Your earnings from it · −₹179.10" with "Taken from your next payouts · see Money", from the money read's `events[]` entry for this event: earnings `earningsPaise` (not `availablePaise`, which is clamped at 0) and `chargePaise`. When `chargePaise` is 0 or absent, no money line, as before.
   - The fee words never say "from Orbit": the host bears it (Take 20, host agreement v1 5(b)).
2. **WEB17 landed first** (#438), so:
   - The **Edit event** pill goes in WEB17's event header (`[host]/events/[id]/layout.tsx`), for an Admin, published or draft, not cancelled → `/<host>/events/<id>/edit`. The old `/events/[id]` page is now a redirect, so it is left alone.
   - In the Events list, a **draft's row** links to its Edit and gets **Continue**. Upcoming and past rows keep linking to the event page.
   - WEB17's Tickets tab already edits ticket types. Edit's ticket section uses the same `ticketBody` rules (in `console/src/event.ts`): reuse them, don't port a second copy.
3. **WEB18 is on the branch below** (Attendees, Door). Don't touch those folders.

## Amendments, 24 Dec (EVENT17, API27)

1. **The cancel takes what the host saw (API27, #448).** `POST /events/:id/cancel` sends `backPaise` and `chargePaise` from the exact stats the confirm showed (`paid.backPaise`, `paid.chargePaise`). On 409 `changed` nothing was cancelled: the action reads `GET /events/:id/stats` again and returns it, the confirm redraws with the new rows and the API's line (focus on the line), and the host confirms again. The done line and the aside's count use the stats that were confirmed.
2. **A moved date or place is told to holders (EVENT17, #447).** Save's step on a published event with buyers no longer says "Orbit doesn't tell ticket holders". `edit.ts changeOf` ports the API's rule (`api/src/events/rules.ts`) over the event as read and Save's body: a start moved more than 2 h, or another place, gives holders 7 days to take a full refund, and Orbit's buyer fee and commission on those refunds come from the host's earnings. Step words: "<n> tickets are sold. Holders are told, and can take a full refund for 7 days; Orbit's fee on those refunds comes from your earnings.", else "<n> tickets are sold. Holders are told." Stats that didn't load count as sold, without the number. The Event read has no `movedFrom`, so small moves that add up past 2 h show the no-refund words (the API still refunds them). The Overview money row "Cancel charge" is now "Fee on cancel or date-change refunds", as that charge can come on a live event.
