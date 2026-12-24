# WEB26: Console, a series (repeats) on Edit (plan F42 B14; EVENT16 #450, API27 #448; Take 14)

Board: `/Users/abhinavtej/Startups/orbit/docs/context/artifacts/console-canvas/indigo/project/EditRepeat.dc.html`, which is `EditEvent.dc.html` at `mode="draft" repeat="weekly"`. The Repeats markup is EditEvent lines 84-122 and its logic is lines 349-393.

- **No API or contract change.** Every route and shape below was read on origin/main.
- **The board draws the draft only.** A published date in a series (this date / the rest, cancel the rest, Add dates) has no board. Those parts are built from the API in Edit's existing patterns, and each is an owner call below.
- **Event Partner has no series UI** (nothing in `host/src`), so there are no words to port.
- **The `lead` prop is not on main.** WEB21 part B exists only as a plan (`docs/context/web21b-console-lead-crew.md` on `claude/console-web21`). If `EditForm` has `lead` when you build, gate as "Who can do each" says. If not, build the Admin's view and leave the lead rows as one `lead`-ready condition each.

## What the API gives

| Call | Who | Body → answer | Refusals (show the API's message as sent) |
| --- | --- | --- | --- |
| PUT `/events/:id/repeat` | Admin | `Repeat {every, until? \| count? 2–52}`, exactly one → `TeamEvent` | 409 `notDraft` "Only a draft can repeat. Add dates to its series instead." · 409 `needsDate` "Pick the first date's day and hours first: the repeat counts from them." · 409 `venueRepeat` "This draft asked a venue, which holds one date's hours, so it can't repeat. Withdraw the ask first." · 409 `oneDate` "That repeat ends before a second date. Pick a later end or more dates." |
| DELETE `/events/:id/repeat` | Admin | none → `TeamEvent` | 409 `notDraft` "Only a draft's repeat can be removed. Cancel the dates you don't want instead." |
| PUT `/events/:id/venue-ask` | Admin | (WEB19) | new: 409 `venueRepeat` "This draft repeats, and a venue holds one date's hours. Remove the repeat to ask a venue." |
| POST `/events/:id/publish` | Admin | `{}` → `TeamEvent` (date 0; dates 1 to 11 are made with it) | as WEB19, plus 409 `oneDate` (the draft's start moved past the rule's end) and 409 `busy` "Something changed while this was saving. Try again." |
| PATCH `/events/:id/rest` | Admin and lead | `EditRest` (= `EditEvent`, no `slug`) → `TeamEvent[]`, the changed dates | every PATCH refusal, as `"<Sun 27 Dec>: <message>"` with `eventId` of the date that refused. All or nothing. 409 `ended` / `cancelled` when this date is no longer first of the rest. 403 `adminOnly` for a lead. 404 when a lead has no seat on a later date. |
| GET `/events/:id/rest` | Admin | → `RestPreview` | 409 `notNow`, `ended` (as cancel) |
| POST `/events/:id/cancel-rest` | Admin | `CancelEvent {reason, backPaise, chargePaise}` → `TeamEvent[]` | 409 `changed` "Sales or refunds changed since you looked. Check the new amounts and cancel again." with `{backPaise, chargePaise}` **totals only**, nothing cancelled · 409 `notNow`, `ended` |
| POST `/series/:id/more` | Admin of the host | none → 201 `EventRow[]` | 409 `noMore` "No more dates fit: 12 are coming up already, or the repeat has ended." · 409 `notNow` "Publish the first date before adding more." · 409 `busy` |

Facts the UI leans on:
- **"The rest"** is this date and every later one by (startsAt, id) that is not ended and not cancelled. A draft's rest is itself.
- **A rest edit** moves each later date by this date's delta. Every other key goes onto each date as sent.
- **`Series.until`** is the end of its India day (23:59:59.999 IST). `Series.index` is 0-based.
- **`RestDate.tickets`** counts paid tickets only. Free bookings on those dates are cancelled too, but aren't counted.
- **Add dates** tops up to `SERIES_AHEAD` (12) upcoming published dates, counted from the series' last index, cancelled dates included.
- **GET `/hosts/:id/events`** `upcoming` holds every non-draft, non-ended date, cancelled ones too, each with `series`.
- **A published series date can't have a venue ask**, so `venueHeld` can't arise on it.

## 1. Repeat on a draft (the board)

**Where:** Basics, under How long, on a draft, for an Admin. New controlled component `Repeat` in `edit/repeat.tsx`; its state lives in `EditForm`.

- **Repeats** (`fieldset`/`legend`, pills with `aria-pressed`, through `form.tsx`'s `pills` helper): "Doesn't repeat", "Every week", "Every month".
- **Ends** (only when it repeats): "After a number of dates", "On a date".
  - Count: `role="group"` `aria-label="Number of dates"`, with "−" (`aria-label` "One date fewer", off at 2), "**N dates**", and "+" ("One date more", off at 52). It starts at 12, the board's `n`.
  - Date: label "Last date", `<input type="date">`, `min` the form's Day, `max` `LAST_DAY`.
- **Preview** (`role="status"`, three lines, from `repeatPreview` over the form's Day, Starts at and How long, saved or not):
  - bold: "12 dates, Sun 13 Dec to Sun 28 Feb";
  - grey: "13 Dec, 20 Dec, …" (the first 12, then ", …" when there are more);
  - grey note: "Each date is its own event, with its own tickets." With more than 12: "The first 12 go out when you publish. Add more as they pass: 12 are coming up at a time."
  - No day, time or length: the API's `needsDate` line replaces the three.
  - Fewer than 2 dates: the API's `oneDate` line replaces them.
- **A live venue ask** (`venueAsk.status` asked or held): the chips are `disabled` and the API's `venueRepeat` line (PUT repeat's) shows under them.
- **The reverse, in `venue.tsx`:** when the saved draft has `e.series`, the ask form is replaced by the API's other `venueRepeat` line (PUT venue-ask's).

**Set and clear go with Save draft.** The board draws no button of its own.
- **State:** `rep` is a `RepeatForm`, re-synced in render from `e.series` under its own key. Don't fold it into the `seen` key: a PATCH re-read must not wipe unsaved repeat picks.
- **Dirty and problem:** `dirty` becomes `bodyDirty || repeatDirty(rep, repWas)`. `saveProblem`'s line is followed by `repeatPreview(...).problem`, so Save is off with the API's words before any call is made.
- **`commit`:**
  1. `saveEvent` if the body has keys. The repeat counts from the saved start, so the PATCH goes first.
  2. If that went (or wasn't needed) and the repeat is dirty: `setRepeat(host, id, repeatBody(rep))`. `null` sends DELETE.
  3. A refusal at either step stops there and shows the API's message in the existing `note` (`role="alert"`). What was saved stays saved, and the re-read shows it.
  4. Both are inside the one `saving.run`.
- **Publish** stays off while dirty ("Save your changes first."), so it always counts the saved series.

**Checklist When row, with a saved series:** "Every Sunday, 6 to 9 PM · 12 dates" (`repeatLabel`, the hours, and the rule's total). It is still done or needed by `missing` alone.

**Publish:**
- Label: `seriesMade(e)` is `datesOf(start, end, e.series, 0, SERIES_AHEAD).length`. Above 1: "**Publish 12 dates**" (busy: "Publishing…").
- With a series and `seriesMade < 2`: Publish is off and `pubWhy` is the API's `oneDate` line.
- Done: "Published 12 dates. They're on Orbit now." Keep the count in the `justPublished` state.
- Refusals: `oneDate` and `busy` carry no `missing`, so the existing `pubSaid` path shows them. `publishEvent` needs no change.
- The line under the pill stays.

## 2. A published date in a series (no board)

**Basics**, where the chips were: one read-only line, "Repeats · Every Sunday" (`repeatsOf(e)`). No index.

**Save: this date or the rest**
- **Where:** the aside's Save bar, above the Save pill.
- **When:** `e.series`, published, not ended, and `laterDates(...) !== 0`.
- **What:** a `role="radiogroup"` with legend "Save for", options "This date" (default) and "This and 3 later dates". When the count is unknown (the host events read failed, or a lead), the second reads "This and every later date".
- Under it when "rest" is picked: "Only what you change here changes on the later dates. A new day or time moves each by as much."
- It resets to "This date" after each save and on re-sync.
- **Sending:** "rest" calls `saveRest(host, id, body)`, the same `bodyOf` body, parsed by `EditRest`. `editKeys` never sends `slug`.
- **Done:** "Saved on 4 dates." (the answer's length).
- **The move step** (`moveStep`) still runs first. For "rest" pass `sold = null`, so it reads "Ticket holders are told…" without this date's count. Later dates have holders of their own.
- **A refusal that names a date:** the API's line as sent ("Sun 27 Dec: People have bought tickets for this event, so it can't end earlier. …"), then "No date was changed." When `eventId !== e.id`, add a link "Open that date" → `/<host>/events/<eventId>/edit`. Focus goes to the note, as today.
- **A lead's 404** (no seat on a later date): "You lead this date only. Save this date." Map it in the action when `lead` exists.

**Cancel: this date or the rest** (`cancel.tsx`; Admin; `canCancel`; `e.series`)
- **Start step:** under the Reason field, a radiogroup "Cancel" with "This date" (default) and "This and every later date". The pill stays "Cancel event".
- **"This date":** today's flow, untouched (stats, `cancelRows`, `cancelEvent`).
- **"Rest":** the pill calls `restPreview(host, id)` ("Loading…", inside `useWrite`).
  - Refused or failed: the API's message, or "Couldn't load what goes back.", and it stays on start.
  - Loaded: the confirm step.
- **Confirm**, from `restRows(preview)`:
  - Question (focused): "Cancel Sunday Jam on 4 dates, from Sun 13 Dec?"
  - One row a date: "Sun 13 Dec" · note "18 paid tickets" or "Nothing paid" · value its `backPaise`.
  - Total: "Buyers get back" · `preview.backPaise` · note "40 paid tickets on 4 dates".
  - When `chargePaise > 0`: "Fee on these refunds" · −`preview.chargePaise` · note "From your earnings".
  - `backPaise` 0: the date rows without amounts, and "Nothing was paid, so nothing goes back."
  - Line: "Every ticket holder on each date is told, with your reason. This can't be undone."
  - Pills: **Keep them** and **Cancel 4 dates** ("Cancelling…").
- **Sends** `cancelRest(host, id, reason, { backPaise: preview.backPaise, chargePaise: preview.chargePaise })`: exactly the two totals on screen.
- **409 `changed`:** nothing was cancelled, and the 409 has totals only. The action reads GET `/events/:id/rest` again and returns it. The confirm redraws from it with the API's line and focus on the line (the `fresh` / `changed` / `saidRef` mechanics `cancel.tsx` already has). The host confirms again. If the re-read failed, the old rows stay with the API's line; the next confirm re-reads again.
- **Done:** this date re-reads as cancelled, into the existing cancelled view. `Before` gains `dates?: number`, and `cancelledLine` then says "₹12,000 is going back to the buyers of 40 tickets, on 4 dates." (nothing paid: "4 dates cancelled.").
- **Other refusals** (`notNow`, `ended`): the API's message through the existing `said`.

## 3. Add dates (no board)

- **Where:** Edit's aside, on a published, not-cancelled date with `e.series`, for an Admin. A small block under the Published line:
  - "Every Sunday · 9 dates coming up". The count is the series' upcoming published rows, this one included.
  - The pill **Add dates** ("Adding…").
- **When the pill shows:** `canAddDates(series, rows, now)`. When false there is no pill, and the API's `noMore` line shows in grey.
- **When the host events read failed:** show the pill and let the API answer.
- **Done** (`role="status"`): "Added 3 dates, Sun 7 Mar to Sun 21 Mar." (`addedLine` over the 201's rows).
- **Refused:** the API's message (`noMore`, `busy`, `notNow`), `role="alert"`.

## 4. How a series shows

- **Events list** (board Events.dc.html line 173, "Blue Door Café · Every Friday"): in `events.ts`, `sub` gains " · Every Friday" when `e.series && e.startsAt`, on all three tabs. Search stays by title.
- **Overview** (board Event.dc.html line 452): the When fact's label becomes "When · every Friday" (`repeatsOf` with its first letter lowered).
- **Header (`layout.tsx`):** unchanged. The board puts the label in the When fact, not the header.
- **Index ("3 of 12"):** not on any board, so it isn't shown anywhere.

## 5. Who can do each

| | Admin | Event lead (`lead`) |
| --- | --- | --- |
| Repeats chips, set and clear | yes | hidden (404). A draft with a series shows the read-only "Repeats · Every Sunday · 12 dates". |
| Publish N dates | yes | hidden ("An Admin publishes it.", WEB21b) |
| Series label (list, Overview, Basics) | yes | Overview and Basics. No Events list. |
| Save for this date / the rest | yes, with the count | yes, without the count. `leadProblem` still blocks a day, hours or place change on a published date. A date-named 403 `adminOnly` shows as sent. |
| Cancel this date / the rest | yes | no Cancel section at all (WEB21b) |
| Add dates | yes | hidden (404) |

A lead's Edit page must not read `/hosts/:h/events` or `/events/:id/rest`: both are 404 for a lead.

## 6. Reads and writes

**`edit/page.tsx`:** read GET `/hosts/:host/events` when `draft || (e.series && admin)` (today: draft only). Pass `seriesRows`: `[...upcoming, ...past]` with `series?.id === e.series.id`, or `null` on failure or for a lead. Nothing else is read on open; the RestPreview comes by action.

**`[host]/events/actions.ts`**, in the house shape (`isUuid` on every id, the contract's schema on every body, the API's message back):
- `setRepeat(host, id, rule)`: `null` → DELETE; else `Repeat.safeParse` → PUT. Answers `Said`.
- `saveRest(host, id, changes)`: `editKeys` → `EditRest.safeParse` → PATCH `/events/:id/rest`. Answers `Said & { dates?: number; eventId?: string }`; `eventId` comes from the error body, checked with `isUuid`.
- `restPreview(host, id)`: `{ ok: true; preview: RestPreview } | { ok: false; message }`.
- `cancelRest(host, id, reason, saw)`: `CancelEvent.safeParse` as `cancelEvent` does. Answers `Said & { dates?: number; preview?: RestPreview }`; on `changed` it re-reads GET rest.
- `addDates(host, id, seriesId)`: POST `/series/:seriesId/more`. Answers `Said & { added?: { startsAt: string | null }[] }`.
- `saveRest`, `cancelRest` and `addDates` touch other dates' pages, so they call `revalidatePath(`/${host}/events`, "layout")`, not `again(host, id)`.

## 7. Pure functions (node:test, house style: `ev()` fixture, `ist()` / `iso()`, `NOW`)

**`console/src/edit.ts`**
- `type RepeatForm = { every: "none" | "week" | "month"; ends: "count" | "date"; n: number; until: string }` (`until` is an India day, "YYYY-MM-DD").
- `repeatOf(series: Series | null): RepeatForm`. None gives `{ every: "none", ends: "count", n: 12, until: "" }`. `until` is `toBox(series.until).slice(0, 10)`.
- `repeatBody(r): Repeat | null`. `{ every, count: n }`, or `{ every, until: `${until}T23:59:59.999+05:30` }`. `null` for none, and for "date" with no day picked.
- `repeatDirty(r, was)`: the two bodies differ.
- `repeatPreview(f: Pick<Form, "day" | "time" | "minutes">, r)`: `null` | `{ problem }` | `{ line, dates, note, total }`.
  - Uses `datesOf(start, end, rule, 0, 105)`.
  - `// ponytail: counts to 104, then "Over 104 dates, from Sun 13 Dec"; the API has no cap short of 2100.`
- `seriesMade(e): number | null`: null with no series or no dates; else `datesOf(…, 0, SERIES_AHEAD).length`.
- `checklist`: the When note with a series.
- `laterDates(rows: readonly EventRow[] | null, e, now): number | null`: published, not-ended rows of the series after `e` by (startsAt, id). `null` when rows is null.
- `canAddDates(series, rows, now): boolean`.
  - Upcoming published rows under 12.
  - With a count: max index + 1 < count.
  - With until: `datesOf(lastStart, lastEnd, { every, until }, 1, 1).length === 1`.
  - `// ponytail: the next date is counted from the last row, not the series' anchor and shift (not on Series); a month-end or moved date can be a few days out at the boundary, and the API's noMore then says so.`
- `restRows(p: RestPreview)`: `{ dates: Line[]; totals: Line[]; nothing: string | null; question: (title) => string }`. The totals are the API's own. A date row carries its amount only while Σ `dates[].backPaise === p.backPaise` (`cancelRows`' rule: no row ever makes the sum wrong).
- `restSaw(p)`: `{ backPaise: p.backPaise, chargePaise: p.chargePaise }`.
- `restBefore(p): Before`: `{ sold: p.tickets, tickets: p.tickets, backPaise: p.backPaise, dates: p.dates.length }`. `cancelledLine` gains the dates clause.
- `addedLine(rows)`.

**`console/src/event.ts`**
- `repeatsOf(e: { series, startsAt }): string | null` (`repeatLabel`).
- `hoursLine(e)`: "6 to 9 PM", split out of `whenLine`. `whenLine` then uses it.

**`console/src/events.ts`:** the `sub` suffix.

**Tests**

`edit.test.ts`
- `repeatOf` / `repeatBody` round-trip a count series and an until series: until 23:59:59.999 IST comes back as its day and goes out as the same instant. `repeatBody` parses under the contract's `Repeat`. None gives null. `repeatDirty` is false on an untouched form.
- `repeatPreview`:
  - weekly × 12 from Sun 13 Dec gives "12 dates, Sun 13 Dec to Sun 28 Feb", the 12 days, and the own-event note;
  - count 20 gives ", …" and the first-12 note;
  - monthly from the 31st lands on month ends;
  - an until on the first date's own day gives the `oneDate` line;
  - no day gives the `needsDate` line;
  - an until that is the last date's own day includes it;
  - none gives null.
- `seriesMade`: 4 for count 4; 12 for count 52; null without a series.
- `checklist`: the When note reads "Every Sunday, 6 to 9 PM · 12 dates", and is still needed when `missing` has `when`.
- `laterDates`: counts later published dates; skips cancelled, ended, earlier and other-series rows; null rows gives null.
- `canAddDates`:
  - 12 upcoming is false;
  - 11 upcoming with a count not reached is true;
  - the count reached is false;
  - an until before the next date is false;
  - a cancelled tail still counts its index.
- **The money, `restRows` / `restSaw`:**
  - Three dates: Σ row `backPaise` equals the total row, and the charge row equals `p.chargePaise`.
  - `restSaw(p)` is exactly the two totals shown: parse the shown strings' paise back, or assert against the same fields.
  - A preview whose dates don't sum to its totals shows the API's totals and no per-date amounts.
  - `backPaise` 0 gives the nothing line and no charge row.
  - `chargePaise` 0 gives no charge row.
  - `tickets` reads "paid tickets".
- `restBefore` / `cancelledLine`: "…, on 4 dates."; nothing paid gives "4 dates cancelled."
- `addedLine`: one date; several.
- `moveStep(e, body, null)` on a published date keeps the no-count words. It is already tested; add the rest case only if it isn't covered.

`event.test.ts`
- `repeatsOf` weekly, monthly and null.
- `hoursLine`, with `whenLine` unchanged.

`events.test.ts`
- A series row's `sub` is "Blue Door Café · Every Friday". A lone row is unchanged. A draft with no date gets no suffix.

## 8. Files

All paths are under `/Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/`.

- `console/src/edit.ts`, `edit.test.ts`
- `console/src/event.ts`, `event.test.ts`
- `console/src/events.ts`, `events.test.ts`
- `console/src/app/(console)/[host]/events/actions.ts`
- `console/src/app/(console)/[host]/events/[id]/edit/repeat.tsx` (new: `Repeat`, the chips and preview, and `SeriesBlock`, the aside's Add dates)
- `…/edit/form.tsx`: the `rep` state, `commit`, the Save-for radiogroup, the Publish word, the read-only line.
- `…/edit/cancel.tsx`: the scope, the rest confirm, the 409 re-read.
- `…/edit/venue.tsx`: the `venueRepeat` line.
- `…/edit/page.tsx`: the read and `seriesRows`.
- `…/edit/edit.module.css`: the stepper only, if the existing pill and round-button classes don't cover it.
- `console/src/app/(console)/[host]/events/[id]/page.tsx`: the When fact's label.
- `docs/context/web26-console-repeat.md`: this plan.
- Untouched: `layout.tsx`, `list.tsx` (the row's `sub` already renders), `try.ts`.

House rules as WEB19: `--orbit-*` only; figures through `Figs`; glass pills; `aria-pressed` and `role="radiogroup"`; every label tied to its input; 390 wide; India time; paise integers; one write at a time (`useWrite`, `tryIt`).

## 9. Browser checks

Production build, local API on port 4023 (`ORBIT_API_URL=http://localhost:4023`), an Admin signing in with code 246810, at 1440 and 390.

1. **Draft.** New event makes a draft. In Edit set category, day, time, length, place, a 3:4 poster and a ticket type, and save.
2. **Repeat.**
   - Pick "Every week": the count shows 12 with the preview.
   - Step down to 4: "4 dates, …" and the own-event note.
   - Save draft: the When row reads "Every …, … · 4 dates", and the pill reads **Publish 4 dates**.
   - Reload: the chips are still set.
3. **Refusals in the API's words.**
   - "On a date" with the last date on the first date's own day: the `oneDate` line, Save off.
   - Clear the day: the `needsDate` line.
   - A draft at a seeded Orbit venue with a live ask: the chips are off with the `venueRepeat` line.
   - A repeating draft: the Where ask block shows the other `venueRepeat` line.
   - "Doesn't repeat" then Save: the pill is "Publish" again. Set it back to 4.
4. **Publish 4 dates.** "Published 4 dates." Events › Upcoming shows four rows, each "<venue> · Every <day>". Overview's When label reads "When · every <day>". Each date opens its own public page.
5. **Edit the rest.**
   - On date 2's Edit, change About, choose "This and 2 later dates", and save: "Saved on 3 dates." Dates 3 and 4 show it; date 1 doesn't.
   - Move the start by 30 minutes for the rest: dates 2 to 4 move, and the move step shows first.
   - With a paid booking on date 3 (seeded or made through the API), try an earlier end for the rest from date 2: the line is "<date 3's day>: People have bought tickets…", then "No date was changed." and "Open that date". Nothing changed on any date.
6. **Add dates.** With 4 of count 4, there is no pill and the `noMore` line shows. On a second series (count 20) after publish, 12 are up and there is no pill. After cancelling one date there, the pill shows and adds one date.
7. **Cancel the rest.**
   - On date 2 with paid bookings on dates 2 and 3: type a reason, pick "This and every later date", and press Cancel event. The confirm lists 3 dates, and the row amounts sum to "Buyers get back".
   - Make one more paid booking through the API, then confirm: the `changed` line, the rows redraw with the new total, and nothing is cancelled.
   - Confirm again: the cancelled state reads "… on 3 dates." Date 1 is still published. Dates 3 and 4 open as Cancelled. A holder's Inbox has the reason, and the refunds are written.
8. **Cancel this date alone** on a series date: today's flow, unchanged.
9. **A lone event:** no Save-for, no cancel scope, no series block, no label anywhere.
10. Types, the Console tests, lint and build pass.

## 10. The board against the API (one line each)

- **0 dates:** the board says "Pick a last date from Sun 13 Dec"; the API needs 2 dates, so under 2 shows the API's `oneDate` line.
- **"Add the next N with one tap":** false straight after publish, since Add dates only tops up to 12 upcoming; the note becomes "Add more as they pass: 12 are coming up at a time."
- **Chips on every draft:** the API refuses a draft with a live venue ask, and refuses a venue ask on a repeating draft (`venueRepeat`); each side shows the other's line.
- **Chips with no day picked:** the board always has a day; the API answers `needsDate`, so the preview says its line.
- **"On a date":** the board ends at UTC midnight of the last date; the API keeps the end of its India day, and the preview and the body use 23:59:59.999 IST.
- **The board's loop stops at 104 dates;** the API has no cap, so past 104 the line reads "Over 104 dates, from …".
- **"Picture · Add a 4:3 picture":** WEB19's call 1 stands (Poster, 3:4).
- **Published states:** the board has none; this date / the rest, cancel the rest and Add dates come from the API alone.
- **Index:** `Series.index` exists; no board draws "3 of 12", so it's not shown.
- **RestPreview `tickets`:** paid tickets only, so the rows say "paid tickets" and never "tickets cancelled".
- **409 `changed` on cancel-rest:** it carries totals, not dates, so the confirm re-reads GET `/events/:id/rest`.
- **A lead:** may PATCH the rest but can't GET it or the host's events, so a lead's choice has no count.
- **`repeatLabel` on a date moved alone** reads that date's own weekday (the Series has no anchor): left as is.

## 11. Owner calls (defaults taken unless told otherwise)

1. **The repeat saves with Save draft**, as the board draws no button. Or it writes at once on each chip, as Tickets do.
2. **"Save for: This date / This and N later dates"** sits above Save, with This date as the default. Or a question after Save is pressed.
3. **Cancel's scope** sits under the Reason field, with This date as the default. The rest's statement is one row a date plus the totals, without the earnings breakdown a single cancel shows (RestPreview has no earnings).
4. **Add dates** lives in Edit's aside on any published date of the series. Or on the Events list or Overview.
5. **No "3 of 12"** anywhere. Or add it to the Basics line and the list.
6. **A lead may save the rest** (the API allows it), with no count. Or leads get this date only.
7. **The series label** goes in the Overview's When fact, as the board, not the event header.
8. **The over-12 note is reworded** (the board's promise isn't what Add dates does).
9. **A new repeat starts at 12 dates,** the board's default.
10. **A rest edit that moves dates** shows the holders-are-told step without a sold count, even when nothing is sold on any date. Or read the series' sold counts from the host's events for an exact line.

### Critical Files for Implementation
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/edit.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/app/(console)/[host]/events/[id]/edit/form.tsx
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/app/(console)/[host]/events/[id]/edit/cancel.tsx
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/console/src/app/(console)/[host]/events/actions.ts
- /Users/abhinavtej/Startups/orbit/.claude/worktrees/console-web23-27-48d1b1/api/src/events/routes.ts (read only: lines 462-562 for `editOne` / `editRefused`, 662-720 for publish, 818-1062 for the series routes; with `api/src/events/series.ts` and `contract/src/series.ts`)
- /Users/abhinavtej/Startups/orbit/docs/context/artifacts/console-canvas/indigo/project/EditEvent.dc.html (lines 84-122, 349-393)
## As built (WEB26)

Every route above matched `api/src/events/routes.ts` and `api/src/roles/rules.ts` (repeat, GET rest, cancel-rest: Admin; PATCH rest: Admin and lead; more: the host's Admin). Where the build differs from the plan:
- `addDates(host, seriesId)`: the event id was unused, so it's not sent.
- `saveRest(host, id, changes, lead)`: the action can't know the role, so the form says whether it's a lead's, for the 404's words.
- "On a date" with no last date picked: the preview and Save say the contract's `Repeat` line, "Pick an end date or a number of dates." (else `repeatBody` is null and Save would send DELETE).
- A lead's draft reads "Repeats · Every Sunday · 12 dates" with the rule's total, as the checklist's When.
- `restRows` also gives the confirm pill's words (`go`: "Cancel 4 dates").
- "No date was changed." follows a rest refusal only when it names a date (`eventId`).
- `Repeat` gets form.tsx's `pills` as a prop; Save for and Cancel's scope use `Choices` (counter.tsx).
- Review round: `canAddDates` no longer weighs an `until` (the pill shows under 12 coming up; the API's noMore answers); a rest save's move step is `restMoveStep`'s conditional words (each date is weighed on its own movedFrom and place); the rest cancel's done line uses the dates the API cancelled and says when they differ from those listed; Edit shows one done line at a time.
