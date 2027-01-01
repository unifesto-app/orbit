# The new web Home: the build plan

Eleven steps, built hidden at `/home-next`, then swapped in. The drawings are in `home/`. Checked against the code on 31 December 2026: check again what you touch.

## Corrections made after the draft (they win over anything below)

- **Check by eye against the sample server** (`sample-api.ts`, port 4060), which has the drawings' own sample names. The owner sees each step as screenshots beside the drawings, not at the live address.
- **S10 (the city sheet) changes pages people use today**: today's Home and Explore draw the same sheet. Build it in round 5, but merge it only on go-live day, just before S11.
- **The open pass is the second one, as drawn**, when it can be booked; else the first that can; else the first. (The draft opened the soonest. The second is the Indigo pass, whose Book is the bright button the boards show.)
- **"Look at the weekend"** shows only when the weekend has something. With an empty week it would open an empty page.
- **S9 reads the sign-in** and edits `proxy.ts`, so give its review extra care.
- **Safari's engine:** no tool for it is saved anywhere. The first screen slice (S3) writes the small Swift WKWebView capture once, and the rest reuse it.
- **One button** (the same on every drawing). Every glass button with words is a full pill: `border-radius: 980px`, 11 above and below, 21 left and right, 17 text, so 44 tall, the same at every width. That covers Register, Book, All N, All venues, See all, Sign in, What it costs, the banner's button, Get, Near me and the menu's Get the app. Icon circles are 44. Colours and glass are unchanged. Not this button, so as drawn: the search and city fields, the navbar's afloat capsules, the store badges, and Play's time blocks. Home has no filter chips.
- **17 is a ninth size on the phone**, used by the button alone (the phone's eight go 16, 18). It gets its own `--btn`, so the "eight sizes" test and check allow it there and nowhere else.

## The owner's four answers

1. **Home goes live alone**, and the other pages get the new navbar and footer right after.
2. **Rows don't name the city** while everything listed is in one city. Once there are two, they do.
3. **The brand line banner is as tall as the ticket banner**, so the page doesn't jump.
4. **Hosting uses two photos already on today's Home.**

## Facts to know first

- Tablet (768) and large screen (1920) are drawn too.
- `isIn` lives in `web/src/app/(flow)/login/actions.ts`; `me-link.tsx` only imports it.
- **And these matter:**
  - The API's `Search` schema is not strict. An API that doesn't know a parameter ignores it silently and returns everything upcoming, so the web must never trust that a new filter was applied.
  - `web/src/pages.test.ts` asserts `/home-next` is sent to `/`, and names `(home)/hero`, `(home)/header`, `(home)/menu` as files that must draw `<MeLink`. Both need editing with the work.
  - `web/package.json` runs `node --test src/*.test.ts`, so tests must sit directly in `web/src/`.
  - `web/src/app/globals.css` already turns off every animation and transition under reduced motion. The moves get that for free.
  - `proxy.ts`'s matcher lists paths. A Server Action posted from `/home-next` is not renewed unless that path is added.
  - Privacy says sign-in "sets three cookies". A marker cookie would need that sentence changed, so the plan avoids one.
  - The eight-size rule applies outside the phone picture's own screen.
  - The brand-line banner and the art banner differ in height: 212 vs 232 under the navbar at 1280, about 106 vs 200 at 390.
  - `EventCard` has no doors time.

## Decisions

### a. Slices

Eleven PRs to go-live. Rounds of two builders, never on the same files:

| Round | Builder 1 | Builder 2 |
|---|---|---|
| 1 | S2 rules and data | S3 frame |
| 2 | S4 navbar | S5 Tonight |
| 3 | S6 Play and Saturday | S1 a day's list |
| 4 | S7 Big and Loved | S8 Ticket and Hosting |
| 5 | S9 person's parts | S10 city sheet (merged on go-live day) |
| 6 | S11 go live | |

Dependencies:
- S3 and S2 block S5 to S8.
- S4 needs S3.
- S9 needs S4 and S5.
- S11 needs all, with S1 deployed.

Three things keep parallel slices off each other's files:
- S3 creates `page.tsx` already importing a stub for every section. Each section slice replaces only its own files.
- S2 owns all data shaping.
- S3 ships a `Section` wrapper that carries the navbar tone, so S4 never edits section files.

**Each section is built once for all four widths.** The laptop growth and the large screen are one root rule plus one edge variable. Tablet is a third media block that is cheapest to write while the section is open. Doing it afterwards would reopen eight files and eight reviews, and would leave tablets on a stretched phone page at launch.

### b. API

- **Home needs no new API.** It keeps the one read it has, `/public/search?when=week`, and groups and counts by day in the web.
- **The only addition:** `GET /public/search?day=YYYY-MM-DD` (an India date), for Explore's day view.
  - Rule: events that start on that India day; for today, also ones that began earlier and haven't ended. This is the same rule as `web/src/app/(home)/byday.ts`, so Home's number and Explore's list agree.
  - `total` works as now. `day` wins over `when`. A malformed day is a 400.
- **Contract:** one new pure helper, `dayWindow(day, now): [from, to)`. No type changes.
- **Released apps:** they never send `day`, and the response shape is unchanged, so nothing changes for them.
- **Until it is deployed:** web and API deploy in unknown order, so Explore also filters what comes back to that day itself, and counts `filtered.length < 50 ? filtered.length : total`. That is right against both the old and the new API.
- **Links:**
  - "All 41 tonight" goes to `/explore?when=today`.
  - "All 38 on Saturday" goes to `/explore?day=2027-01-02`.
  - "All venues" and Big's "See all" go to `/explore`, as today.
  - "What it costs" goes to `/for-hosts`; the two Get buttons go to `/for-hosts#ep` and `#pp`, as today.
- **Counts:** exact while the week's `total` is 50 or fewer. Past that, a day not fully inside the 50 shows no number ("All on Saturday") and the server logs a warning. The upgrade then is one `day=` read per day.

### c. Where it lives and how it goes live

| Option | Verdict |
|---|---|
| Env switch | Rejected. Home is prerendered, so the switch is fixed at build; nobody can look at it in production, and whoever deploys with it set ships it. |
| Wait for Explore and the event page | Rejected. This is exactly how designs never reach people. |
| New navbar and footer on every page the same day | Rejected for go-live day. It touches about 20 pages' chrome at once (Explore's own search and city, `/account`'s `#me` slot, a fixed bar over tops built for a static one). That makes the go-live big enough to slip. |
| **Hidden address, then Home alone takes `/`** | **Recommended.** |

How the recommended option works:
- A new route group `web/src/app/(new)/` with its own layout; the page is at `(new)/home-next/page.tsx`, noindex.
- Someone else's deploy can only ever publish `/home-next`.
- S11 moves that file to `(new)/page.tsx` and deletes `(home)/page.tsx`. Two pages at `/` fail the build, so the swap can't half-happen.
- Rollback is a revert of that one PR.
- Mixed chrome is already today's state: Home's hero draws its own header, and `OffHome` hides the shared one on `/`.
- The other pages get the new navbar and footer in the first PR after go-live.

### d. Navbar colour and the opal logo

**One real navbar, painted by per-section skins.**

- `<header>` is fixed and holds the only real controls. Their ink is transparent. Its glass elements carry the `backdrop-filter` blur only, which is the same for both tones.
- Each `Section` holds a skin wrapper: `position: absolute; inset: 0; clip-path: inset(0); pointer-events: none; z-index: 40`.
- Inside the wrapper is a `position: fixed` painted copy of the bar: tints, rims, labels, icons, the logo image, in that section's left and right tone. It is `aria-hidden` and `inert`.
- `clip-path` clips fixed descendants without becoming their containing block. Each skin therefore shows only where its section is, and the tone boundary is the section's own edge, moved by the compositor.
- That gives the "wipes with the page" move with no scroll listener, in exact sync during iOS momentum scrolling.
- Skins hold no `backdrop-filter`, so about 10 to 14 copies are cheap paint.
- Sections must not create stacking contexts (no `isolation`, no `transform`), so every skin sits above later sections' overflow, such as the Duo rising 64 px.

Details:
- **At rest vs afloat:** one `IntersectionObserver` on a 1px sentinel sets `html[data-afloat]`. It is instant, since no move is drawn for it. The two geometries must not be wiped between.
- **City name in skins:** a tiny client component using `useKeptCity()`.
- **Sign in:** skins draw the glass "Sign in"; `html[data-in]` hides it; the real layer draws the initials circle, which has the same colours in both tones.
- **Search field:** when focused or filled, the real field paints its own dark glass and Stone text over the skin.
- **Hover:** the real link's own Lilac text over the skin's.
- **Focus rings:** on the real elements.
- **Saturday:** one "kw" skin for the band strip at 700 and up; one skin per band on the phone (k, k, k, w, w on the left; w on the right).
- **Banner:** tone from the art; "ww" for the brand line, "kk" for the ticket art, switched by `html[data-ticket]`.

**Opal logo.** The opal SVG image sits over a blur cut to the letters. Try `mask` as drawn (`-webkit-mask` first). Its blur is `blur(5px) saturate(1.6)` with no tone-specific brightness, since the SVG is 84% opaque. The footer's large logo gets no `backdrop-filter` at all: the ground behind it is flat.

**Risks and fallbacks, proved first in S4:**
- Safari may not clip `backdrop-filter` with a mask. Fallback: `clip-path: url(#opal)` with `clipPathUnits="objectBoundingBox"`, built from the `LETTERS` paths in `web/src/app/logo.tsx`. Last resort: no blur on the logo.
- Safari with fixed-inside-clip-path during momentum scroll and as the URL bar collapses. Fallback: an `IntersectionObserver` per section sets the tone on the one navbar (a snap, no wipe).

Scroll performance is otherwise low risk: four small fixed blurred elements, no scroll handlers. `corner-shape: squircle` falls back to the plain radius in Safari.

### e. Signed-in parts

- **One Server Action**, `me()`, called once after the page has drawn by one client component in the `(new)` layout. It replaces the three asks made today (`isIn` twice and `isYoung`).
- It returns `null` when signed out, or `{ initials, first, young, ticket }`.
  - `ticket` is the first upcoming confirmed ticket whose event is on today in India and has a `link`.
  - Sources: `GET /me` and `GET /me/tickets` through `ask()` in `web/src/account.ts`.
- `proxy.ts` already renews on Server Action POSTs to `/`.
- The client sets `html[data-in]`, `[data-young]` and `[data-ticket]`, and keeps the answer in a module store, as `me-link.tsx`'s `last` does.
- The page stays the same cached HTML for everyone. No cookie is read on GET.

No jump:
- **Navbar:** a fixed-width slot. "Sign in" by default, the circle at its right end.
- **Banner:** one box height per width for both banners (answer 3), the ticket banner laid over the brand line.
- **Book goes quiet:** by CSS on `html[data-ticket]`.
- **Under-21:** `data-21` / `data-under21` as now. A day whose first five include a 21+ event draws its stack twice through `ByAge`, so a young person still gets five passes and an open one.

No new storage, so Privacy is untouched.

### f. Widths

All four are drawn. Rules, as drawn:

| Window | Page |
|---|---|
| Under 700 | The phone page. Edge 20, 96 above a section, 32 under its heading. |
| 700 to 1079 | The tablet page. Edge 48, 120 / 40. |
| 1080 and up | The laptop page, with `html { font-size: clamp(13.5px, 1.25vw, 19.5px) }` and every size in rem. 1280 is exactly the drawn page; 1560 is its largest. |
| Past 1560 | Content stays 74rem wide in the middle via `--edge: max(3rem, (100vw - 74rem) / 2)`. Section grounds, the banner art and Saturday's bands run edge to edge. Saturday's first band drops its extra left padding and the bands grow with their 4:3 photos. |

Floors:
- Every tap area is `max(44px, 2.75rem)`, including the ones sized by padding: logo, Explore, For hosts, Terms, Privacy, Delete account.
- The smallest text is `max(14px, 0.9375rem)`.
- In the laptop layout under 1280, a closed pass drops the area and keeps the venue. If the second part is a city (answer 2), it stays on one line with an ellipsis. The open pass keeps both.

Root size:
- No CSS under `web/src` or in tokens uses rem, `rlh` or keyword sizes (checked), so the old pages don't move.
- Media queries in em or rem ignore the root.
- `body` is already a fixed 16px, so a visitor's browser font-size setting does nothing today and nothing after.
- Zoom: between 1080 and 1560 CSS px, browser zoom shrinks the CSS viewport, so text keeps its physical size until the window falls under 1080 CSS px. Then the tablet page (16px root) takes over and zoom works normally. At 200% it is the tablet or phone page at double size, so text can still be doubled. Pinch zoom is unaffected.

Still undrawn, with rules:
- The brand-line banner at 768: the laptop markup at the 52 size.
- The ticket banner at 768: the 390 art, as the picture banner does on `home-tablet`.
- Navbar afloat at 768: the laptop bar with search as an icon that opens the field in place.
- The city sheet at 768: three columns.
- Day-empty and nothing-on at 768 and 1920: the laptop state at that width's edge.
- Phones in landscape: the tablet page.

### g. States the boards don't show

| State | Default |
|---|---|
| Fewer than five tonight | The stack keeps the photo's height and the open pass takes the slack; one event is one tall open pass. "All N" is hidden when every event is already in the stack. |
| Nothing tonight, things tomorrow | The first day with events is picked; "tonight" stays in the rail and, picked, says "Nothing listed yet. Try another day." |
| Nothing all week | The `home-nothing-on` board; "Look at the weekend" goes to `/explore?when=weekend`, and shows only when the weekend has something. |
| Morning or evening | Before 5 PM India time: "today", "All N today", "Nothing listed today". From 5 PM: "tonight". Decided on the server from the cached clock. |
| Saturday section's day | The coming Saturday; on a Saturday it is Sunday ("Sunday, sunrise to late"). 3 to 5 events: that many bands, same colours in order. More than 5: five spread evenly through the day by time. Fewer than 3: the section is left out; its events are still under that date in the rail. |
| Sold out, or waitlist | Note "Sold out", no button. With a waitlist: "Join waitlist", going to the event page. |
| Sales not open | Note "Opens Sat 2 Jan", no button. |
| Booking closed | Note "Booking closed", no button. |
| Online | The place line is "Online". |
| Already started | It stays on today, with the note "On now". |
| 21+ | "21+" after the place in `.num`, no dot; hidden for under-21s as now. |
| Long titles | Closed pass: one line with an ellipsis. Open pass and Big's caption: two lines. Saturday band: three. Loved name: one. |
| Poster-only picture | `Art` as it is: the 3:4 poster whole on its tone, in the 4:3 box. |
| Fewer than three big ones | Two: the front one and one tucked. One: the open one alone. None: left out. |
| Fewer than five loved | Sizes by rank from the largest, packed left with the drawn 20 gap. No `next` event: those two lines are omitted. None: left out. |
| Venue closed or fully taken in the window | Left out. No venue has a free stretch tonight: tomorrow's evening, headed "Play by the hour tomorrow". Neither: left out. |
| Venue open past midnight | The lane ends at 12 AM; a stretch reads "10 PM to 12 AM"; the venue page has the rest. |
| Half-hour steps | Blocks sit at fractions of the lane; "5:30 to 7 PM". A stretch is the union of bookable one-hour starts. |
| City picked | Kept, shown in the navbar, not filtering (answer 2). |
| A failed read | That section is left out. A failed week read: "We couldn't load what's on. Try again in a minute." in the stack's place. |
| First view after a deploy | Prerendered with no API, so empty until the first refresh. This is today's behaviour, kept. |

## Common rules (paste at the top of every brief)

- Work in the worktree. Read `web/AGENTS.md` first: Next 16.4.6, docs in `web/node_modules/next/dist/docs/`.
- No new dependencies. Native CSS and HTML before JS.
- Build what the drawings show. Read exact sizes, colours and gaps from the drawing's own HTML, never from a screenshot. Tablet is `home-tablet`, the large screen is `home-large-screen`, and their rules are in decision f.
- New code goes in `web/src/app/(new)/`. Touch nothing under `(home)` unless the brief names it.
- **Text sizes:** only `var(--s1)` to `var(--s8)` from `(new)/new.css`; `var(--btn)` only inside `.btn`.
- **Buttons:** only `.btn` from `(new)/_shell/glass.module.css`. A section picks its tint and never sets its height, padding, radius or text size.
- **Spacing:** `var(--above)`, `var(--under)`, `var(--edge)`.
- **Tap areas:** `var(--tap)`.
- **Units:** all lengths in rem (1rem is 16px at 1280 and under 1080). Px only for 1px or 2px lines, the two floors, and media queries.
- **Media queries:** only `(width < 700px)`, `(700px <= width < 1080px)`, `(width >= 1080px)`, `(1080px <= width < 1280px)`.
- **Colours and glass:** from `@orbit/tokens` (`--orbit-*`). In every glass rule `-webkit-backdrop-filter` comes before `backdrop-filter` (`glass.test.ts`).
- **Fonts:** numbers, prices, dates and times use `.num`; Resolution only on words, via a `.res` class (`numbers.test.ts`).
- **Never sort, group or rank by price.**
- **Motion:** only the six moves on `home-motion`, as CSS transitions under 400 ms with `cubic-bezier(.2,.8,.2,1)`. Nothing else moves.
- **Tests:** go directly in `web/src/*.test.ts`. Run `pnpm --filter @orbit/web test` and `typecheck`.
- Run one dev server, build or typecheck at a time.
- Open a PR into main. Do not merge or deploy.

**By-eye check, every UI slice:**
- At 390, 768, 1080, 1280 and 1920, against the "New" panes.
- Safari's engine at 390 and 1280: the Swift WKWebView window, captured with `CGWindowListCreateImage`.
- Keyboard only: Tab, arrows, Enter, Esc; visible focus.
- With reduced motion on.
- At each width, paste `audit.js` in the console: nothing under 44 to tap, at most eight text sizes outside the Duo's screen (nine on the phone, where the button's 17 is the ninth).
- At 1080: no sideways scroll.

## Slice briefs

### S1 (API46). A day's list (API, contract, Explore)

- **Files:** `contract/src/events.ts`, `contract/src/events.test.ts`, `api/src/events/public.ts`, `api/src/events/discover.test.ts`, `web/src/app/(home)/explore/params.ts`, `explore.ts` and `page.tsx` (the When links only), `web/src/explore.test.ts`.
- **Reuse:** `span`, `listed`, `listedIn`, `cards`; `total` as it is.
- **Build, contract:** `dayWindow(day, now)` returning `[max(now, that India midnight), that midnight + 1 day)`.
- **Build, API:** `Search` takes `day` (`YYYY-MM-DD`, a real date, else 400).
  - With `day`: `listed(now, { from, to, starts: from > now })`, `startsAt < to`, and `startsAt >= from` when the day is in the future.
  - `day` wins over `when`. A past day returns nothing.
- **Build, web:**
  - `Params.day`; `readParams`, `query`, `narrowed` and `heading` ("Saturday 2 January") handle it.
  - A When link drops `day`.
  - `search()` sends `day`, keeps only events on that day by the same rule, and counts as in decision b.
- **Tests:**
  - API: a Saturday list has that day's starts only; an overnight Friday event is not in it; today includes one still running; a bad day is 400.
  - Web: `readParams`, `query` and `heading` with a day.
- **By eye:** `/explore?day=<coming Saturday>` at 390 and 1280. Old links are unchanged.

### S2 (WEB81). Home's rules and data (no screen)

- **Files:** `web/src/app/(new)/_home/rules.ts`, `(new)/_home/data.ts`, `web/src/home-rules.test.ts`.
  - In `(home)/byday.ts`, add an optional `cap = 3` parameter.
  - In `(home)/data.ts`, export `read` and `settled`. Nothing else there.
- **Reuse:**
  - `byDay`.
  - `statusOf` (`(home)/event/[slug]/status.ts`).
  - `bookAction`, `isNews`, `seatsLine`, `span`, `slotPrice`, `formatPrice` (contract).
  - `rotate`, `startsFor`, `indiaDate`, `nextDay` (`(home)/slots.ts`).
  - `seats`, `bigWhen`, `bigPrice` (`(home)/big-lines.ts`).
  - `time` and `timeUp` (`app/format.ts`).
- **Build, pure, in `rules.ts`:**
  - `dayWord(now)`: "today" or "tonight", turning at 17:00 India time.
  - `week(events, total, now)`: seven days, each `{ date, label ("tonight" | "today" | "tomorrow" | "Sat 2"), long, events, count | null }`. `count` is null when `total > events.length` and the day is on or after the last returned event's day.
  - `firstDay(days)`.
  - `openPass(rows, now)`: the second when it can be booked, else the first bookable, else 0 (see Corrections).
  - `passNote` ("4 left", else the status's short tag when it is news) and `passAction` (label and href, or null). Book goes to `/event/<slug>/book`; a waitlist goes to the event page.
  - `mixedCities(events)` and `placeLine(e, mixed)`: `{ venue, second: { text, kind: "area" | "city" } | null }`, or "Online".
  - `sunDay(now)`: the next Saturday, or Sunday on a Saturday.
  - `spread(events, 5)`: by time, evenly by index.
  - `lanes(slots, now)`: free stretches inside 17:00 to 24:00 as `{ from, to, station, pricePaise (lowest hour), vary }`.
  - `stretchLabel`: "7 to 9 PM", "10 PM to 12 AM", "6 PM", "5:30 to 7 PM"; phone form "From 10 PM".
  - `bigOrder`: the top three by `taken`, then date order.
  - `whenShort(at, now)`: "Tonight 10 PM", "Tomorrow 8 PM", "Sat 9 PM".
- **Build, `data.ts`:** `homeNext()` with "use cache" and the same `cacheLife` as `homeData`.
  - The same four reads in one `Promise.allSettled`. The clock is read inside.
  - Play: the rotated venues' slots; tomorrow's when none has a stretch left tonight.
  - It returns everything the sections draw, plus `mixed`.
  - Warn when `total > events.length`.
- **Tests:**
  - Week: start-day rule, counts, the cap making counts null, the default day.
  - Lanes: half-hour steps, hours already past, a stretch to midnight, differing prices.
  - Small asserts: `sunDay` on a Friday, Saturday and Sunday; `spread`; `placeLine`.
  - A scan: no `sort(` in `(new)/` whose line mentions `price`.

### S3 (WEB82). The frame at /home-next

- **Files:**
  - `(new)/layout.tsx`, `(new)/new.css`, `(new)/home-next/page.tsx`.
  - `(new)/_shell/`: `section.tsx`, `opal.tsx` with the opal SVGs, `footer.tsx` with its CSS, `glass.module.css`.
  - `(new)/_home/banner.tsx` with its CSS.
  - Stubs returning null: `(new)/_home/{tonight,play,saturday,big,loved,ticket,hosting}.tsx`.
  - `web/src/app/res-font.ts`: the Resolution `localFont`, moved out of `(home)/layout.tsx`; both layouts import it.
  - `web/next.config.ts`: add `"home-next$"` to `keep`.
  - `web/src/pages.test.ts`: `/home-next` is kept.
  - `web/src/numbers.test.ts`: also scan `(new)`.
  - New `web/src/sizes.test.ts`.
- **Reuse:** `Young` (`(home)/young.tsx`), `FOOTER_LINKS`, `SOCIAL`, `COPYRIGHT`, the footer's two glyphs, `Figures`, the tokens.
- **Assets:** opal SVGs from `pictures/opal-{white,black}-{s,l}.svg`.
- **Build, `new.css`:**
  - `--s1` to `--s8`. Laptop and tablet: 15 (`max(14px, .9375rem)`), 17, 21, 26, 36, 52, 72, 128. Phone: 14, 16, 18, 21, 26, 30, 40, 64.
  - `--above` and `--under`: 9 / 3rem on the laptop, 7.5 / 2.5 on the tablet, 6 / 2 on the phone.
  - `--edge`: 1.25rem on the phone, 3rem on the tablet, `max(3rem, (100vw - 74rem) / 2)` on the laptop.
  - `--tap: max(44px, 2.75rem)`.
  - `--btn: max(14px, 1.0625rem)`: the button's text, 17 at every width.
  - The root clamp at 1080 and up.
- **Build, components:**
  - `Section({ tone, ground, children })`: the section, its padding, `position: relative`, and a `Skin` stub that returns null.
  - `Opal({ tone, size })`.
  - `.btn` in `glass.module.css`, once for the whole site: `box-sizing: border-box; min-height: var(--tap); padding: .6875rem 1.3125rem; border-radius: 980px; font-size: var(--btn); line-height: 1.375rem`, words centred on one line. Tints are separate classes.
  - Footer, per `home-full`'s foot at all four widths. No `backdrop-filter` on its logo.
  - Banner: the brand line on Indigo, its box the height of the art banner (answer 3).
  - Page: `noindex`, a visually hidden `h1` "What's on, on Orbit", `instant = false`; banner, the seven stubs in order, footer.
- **Boards:** `home-banner-nothing-set`, the foot of `home-full`, `home-tablet`, `home-large-screen`.
- **Tests:**
  - `sizes.test.ts`: every `font-size` in `(new)/**/*.css` is `var(--s1..8)`, or `var(--btn)` in `glass.module.css`, with one named file exempt for the Duo's screen; every `<Section` in `(new)/_home` passes `tone`.
  - `pages.test.ts` and `numbers.test.ts` as edited.
- **By eye:** the common list. `heyorbit.in/` and every other page unchanged.

### S4 (WEB83). The navbar

- **Files:** `(new)/_shell/{navbar.tsx, navbar.module.css, skin.tsx, afloat.tsx, city-name.tsx, menu.tsx, menu.module.css}`; fill the `Skin` stub in `section.tsx`; `web/src/pages.test.ts` (add the new navbar and menu to the sign-in-link list).
- **Reuse:**
  - `CityPicker`, `useKeptCity`, `useAskCity` (`app/city.tsx`).
  - `MeLink` (`(home)/me-link.tsx`) until S9.
  - `Icon` (`app/icons.tsx`).
  - The `<dialog>` logic of `(home)/menu.tsx`, lifted unchanged.
  - `MAX_QUERY`, `Opal`, `glass.module.css`.
- **First, prove it.** On a throwaway local page (not committed) with a dark block, a photo, a split block and a Pearl block, check in Chrome and in Safari's engine at 390 and 1280:
  1. The skin wipe.
  2. The opal blur cut to the letters.
  If either fails, use the fallback in decision d and say so in the PR.
- **Build:** decision d in full.
  - Laptop: logo, bar, city, Explore, For hosts on the left; a 320-wide search field and the sign-in slot on the right.
  - Tablet: the same, with search as an icon.
  - Phone: logo, city, search icon, menu icon.
  - Search is `<form action="/explore" role="search">` with `name="q"`.
  - On tablet and phone the icon opens the field in the navbar's place as a `popover` (autofocus, Esc, a close button with `popovertargetaction="hide"`).
  - Menu: full-screen Indigo, the words large (Explore, For hosts, Sign in or Account, Careers), "Get the app" at the foot.
  - Move 6 (200 ms blur between icons) with `@starting-style`.
  - The sign-in slot has a fixed width.
- **Boards:** `home-navbar-as-you-scroll`, `home-menu`, `home-menu-signed-in`, `home-searching`, tile 5 and 6 of `home-motion`, the tops of `home-tablet` and `home-large-screen`.
- **Tests:** `pages.test.ts` (edited), `glass.test.ts`.
- **By eye:** the common list, plus:
  - Scroll slowly across the banner's foot and the footer; the afloat capsule appears on the first scroll.
  - Search by keyboard on all widths.
  - Menu: focus stays inside, Esc closes.
  - No horizontal shift of any control while a boundary crosses the bar.

### S5 (WEB84). Tonight

- **Files:** `(new)/_home/{tonight.tsx, tonight.module.css, glide.tsx}`.
- **Reuse:**
  - `homeNext`, `rules.ts`.
  - `Art` (`app/cards.tsx`).
  - `from21`, `under21` (`(home)/age.ts`); `ByAge` (`(home)/age-tag.tsx`).
  - `formatPrice`, `Section`.
- **Build, no JS but `glide.tsx`:**
  - The day rail is a radio group. Two Resolution words, then five `.num` dates. The picked one comes from `firstDay`.
  - Each day's panel is shown with `:has(:checked)`.
  - A day's stack is a radio group of up to five passes, in the pass colours by position: Ink, Indigo, Iris, Lilac, Pearl.
  - The open pass is `flex: 1` (move 1, 320 ms on `flex-grow`). Its price cross-fades to the Book or Register link in the same cell. Its title links to the event.
  - The open pass's right padding is smaller than a closed one's, so the title stays on one line beside the button: .75rem against 1.5rem on the laptop and tablet, .375rem against 1.125rem on the phone, where the button's cell also has `margin-left: -.375rem`.
  - The photo box stacks the day's pictures. The picked one wipes in with `clip-path` (320 ms); the old one stays under until covered. Only the first is eager, with `fetchPriority="high"`.
  - Laptop: the rail over the stack on the left, the photo on the right, both exactly `33rem` tall. "All N" is dark glass on the photo's corner.
  - Tablet: the rail in a column beside the photo, the stack full width under both.
  - Phone: rail, photo, the stack overlapping its foot, "All N" full width.
  - Place line from `placeLine`: `<span data-area>` is hidden in closed passes at 1080 to 1279; `data-city` is not.
  - `glide.tsx` (about 15 lines): on `change`, set `--x` and `--w` of one underline from the picked date's `offsetLeft` and `offsetWidth` (move 2, 240 ms). No underline under the two words.
  - Under-21: a day whose five include a 21+ draws its stack twice through `ByAge`, with different radio names.
- **Boards:** `home-hero`, `home-day-picked`, `home-day-empty`, `home-nothing-on`, `home-less-motion`, tiles 1 and 2 of `home-motion`, `home-tablet`, `home-large-screen`.
- **Tests:** the existing scans, plus a scan that `tonight.tsx` passes times and prices through `.num`.
- **By eye:** the common list, plus:
  - At 1080, 1280 and 1920 the stack's and the photo's `getBoundingClientRect().height` are equal, with five, two and one passes (fixtures in a copy of `sample-api.ts`).
  - Arrow keys move the day and the open pass.
  - Sold out, not open, online, 21+ and a very long title.

### S6 (WEB85). Play by the hour, and Saturday

- **Files:** `(new)/_home/{play.tsx, play.module.css, saturday.tsx, saturday.module.css}`.
- **Reuse:** `Tile` (`(home)/play.tsx`), `startHref` (`(home)/h/[slug]/venue.ts`), `Art`, `rules.ts`, `Section`.
- **Build, Play:**
  - Up to four venues (three on the phone). Each has a picture or name tile, its name and line, and a lane from 5 PM to midnight.
  - One absolutely placed link per free stretch, with `left` and `width` as fractions of the lane.
  - Row colours: Indigo, Iris, Lilac, Pearl.
  - Each block's `aria-label` is "name, stretch, price an hour".
  - A block opens `startHref` at the stretch's first start.
  - Tablet and phone: the venue over its lane.
- **Build, Saturday:**
  - Three to five bands, Pearl to Ink. The sun-arc top padding goes by position.
  - Each band: the hour, a 4:3 picture, title, venue, price.
  - Edge to edge.
  - Phone: stacked rows, the photo on the right.
  - "All N on Saturday" goes to `/explore?day=`.
  - `Section tone="kw"` for the strip; on the phone, one per band.
- **Boards:** `home-full`, `home-tablet`, `home-large-screen`.
- **Tests:** the existing scans.
- **By eye:** the common list, plus:
  - Three and four bands.
  - Half-hour stretches and a venue with no picture.
  - "tomorrow" in the heading.
  - The navbar over the bands at every width: left dark ink, right light.

### S7 (WEB86). Big ones, and Most loved

- **Files:** `(new)/_home/{big.tsx, big.module.css, loved.tsx, loved.module.css}`.
- **Reuse:** `seats`, `bigWhen`, `bigPrice`, `initials`, `Art`, `from21`, `Tag21`'s rule, `Section`.
- **Build, Big:**
  - Three fixed slots: back, middle, front. A radio picks which event is in front; the default is the last by date. The other two sit behind in date order.
  - Events move between slots by `transform` with a brightness change (move 3, 380 ms).
  - The small and the large date labels cross-fade.
  - The front caption carries Book and the seats bar. The front photo links to the event.
  - Phone: the same, standing up.
  - Tablet: the smaller deck on `home-tablet`.
- **Build, Loved:**
  - One row on a shared baseline. Sizes by rank: 320, 248, 212, 180, 144, as rem.
  - Initials, or a host's logo. Never a photo.
  - The count sits in a bite out of the portrait.
  - Name, line, then `whenShort` and the next event when there is one.
  - Tablet and phone: a native sideways scroll with snap. No `overscroll-behavior`, so the platform's pull is move 4.
  - `Section tone="kk" ground="pearl"`.
- **Boards:** `home-full`, `home-most-loved-no-photos`, tiles 3 and 4 of `home-motion`, `home-tablet`, `home-large-screen`.
- **Tests:** the existing scans.
- **By eye:** the common list, plus:
  - One, two and three big ones.
  - One, three and five loved.
  - The navbar turning dark over Most loved, with the edge wiping.
  - The Duo's top over the Pearl section, once S8 is in.

### S8 (WEB87). Your ticket, and Hosting

- **Files:** `(new)/_home/{ticket.tsx, ticket.module.css, hosting.tsx, hosting.module.css}` and their images.
- **Reuse:** `qr`, `qrPath` (contract), as `(home)/ticket.tsx` does; `Stores` (`(home)/stores.tsx`); `SITE`.
- **Assets:**
  - The Duo frame: `pictures/duo.webp`.
  - The door photos: two already on today's Home, as the drawings here show (answer 4). The owner may swap them later.
- **Build, ticket:**
  - `id="app"`; the heading "Your ticket lives in your pocket".
  - The Duo 45rem tall, rising 4rem over the section above.
  - Its screen is HTML scaled by `transform`, with fixed sizes. This is the one file exempt in `sizes.test.ts`.
  - The real `/app` QR.
  - "Scan the ticket to get the app" at 700 and up only.
- **Build, hosting:**
  - Two doors, each a photo with a pass over its foot marked "Example", carrying no numbers.
  - Its name, line and Get button.
  - "What it costs".
- **Boards:** `home-full`, `home-nothing-on`, `home-tablet`, `home-large-screen`.
- **Tests:** the existing scans.
- **By eye:** the common list, plus the QR scanned with a phone.

### S9 (WEB88). The person's parts

- **Files:**
  - `(new)/_shell/me.ts` ("use server"), `(new)/_shell/me.tsx` (client).
  - `navbar.tsx` (the slot), `(new)/layout.tsx` (swap `Young` for it).
  - `(new)/_home/banner.tsx` with the ticket art.
  - `web/src/proxy.ts`: one matcher line, `{ source: "/home-next", has next-action }`.
  - `web/src/pages.test.ts`, new `web/src/me.test.ts`.
- **Reuse:** `ask`, `isOut` (`web/src/account.ts`); `REFRESH`; `hiddenFrom`, `Me`, `MyTickets` (contract); `initials`; the re-ask-on-return logic of `(home)/young.tsx`.
- **Assets:** `pictures/banner-ticket-1280.webp` and `pictures/banner-ticket-390.webp`.
- **Build:** decision e.
  - The banner's title: "See you at 9 tonight, Aarav" ("today" before 5 PM).
  - Its line: the event and the venue.
  - "Open your ticket" goes to `/t/<link>`, with `prefetch={false}`.
- **Boards:** `home-banner-ticket-today`, `home-signed-in`, `home-menu-signed-in`.
- **Tests:** `me.test.ts` on the pure `todayTicket(tickets, now)`:
  - Today's confirmed ticket with a link is chosen.
  - Tomorrow's, a cancelled one and one with no link are not.
- **By eye:** the common list, plus:
  - Signed out, signed in, signed in with a ticket today (a seed account), and under 21.
  - In each, record a load with the Performance panel: no layout shift.

### S10 (WEB89). The city sheet

- **Files:** `web/src/app/city.tsx`, `web/src/app/city.module.css`.
- **Reuse:** all its logic, unchanged.
- **Build:** the sheet's look and the "Near me" button inside the field, per the four boards. The words in `NO` are unchanged.
- **Merge only on go-live day, just before S11:** this file is shared, so today's Home and Explore get the new sheet on merge.
- **Boards:** `home-city-sheet`, `-search`, `-none`, `-location-off`, `home-city-kept`.
- **Tests:** the existing `near.test.ts`.
- **By eye:** the common list, on `/home-next` and on `/explore`.

### S11 (WEB90). Go live

- **Before:**
  - S1 deployed, S10 merged.
  - The owner's yes after looking at `/home-next` at the five widths and on an iPhone.
  - The four answers still stand.
- **Files:**
  - Move `(new)/home-next/page.tsx` to `(new)/page.tsx`. Canonical "/", indexable. The LD+JSON block moves over from `(home)/page.tsx`.
  - Delete `(home)/page.tsx`.
  - `next.config.ts`: drop `"home-next$"`.
  - `proxy.ts`: drop the `/home-next` line.
  - `pages.test.ts`: `/home-next` is sent to `/` again.
- **Tests:** the suite.
- **By eye:** the common list on `/`, plus:
  - `/#app` from another page.
  - Moving to and from Explore and an event.
  - Sign in, then back to Home.
- **Rollback:** revert this PR.

### After go-live (separate cards)

- **S12 (WEB92):** delete the old Home's own files. Check each with grep first. `Card`, `Tile`, `band`, `figures`, `slots.ts`, `ticket.tsx`, `loved.module.css` and `defs.tsx` are used by other pages and stay.
- **S13 (WEB91), first after go-live:** the new navbar and footer on every other page.
- Later:
  - Home per city.
  - One `day=` read per day once a week passes 50.
  - HQ banners.

### Critical Files for Implementation

- web/src/app/(home)/data.ts
- web/src/app/(home)/byday.ts
- api/src/events/public.ts
- web/next.config.ts