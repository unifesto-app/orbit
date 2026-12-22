# WEB14 · Console shell, host switcher, phone width (plan F42 slice B37)

Written 23 Dec 2026. PM task WEB14 (covers B37, H18). Builds the Console's frame from the approved, indigo canvas
WjLCQRhuw8jfyHeokNQUG6: Take 1's side nav and Take 15's phone width. Waits on nothing. No API or contract change.

## Boards to build from

Local copies (not in git; read them, don't copy them in):
`/Users/abhinavtej/Startups/orbit/docs/context/artifacts/console-canvas/indigo/project/`

- `Main.dc.html`: the side nav (lines 51–98), the phone rules (the `@container (max-width: 600px)` block, lines 26–45),
  and the page frame (`main.page`, lines 100–111). Its `renderVals0` has the sample nav, hosts and role lines.
- `PhoneHome.dc.html`: Main at 390 wide.
- `NoHost.dc.html`: the nav with no host (no switcher).
- `Account.dc.html`, the `aside` at lines 99–105: "This account", Sign out and its grey line.
- `VenueToday.dc.html` line 166 and `Event.dc.html` lines 380–388: a venue's and an Event lead's or Crew's nav (later
  slices; listed so the nav code has room for them).

Where code and a board disagree, stop and ask; don't redraw.

## What the shell becomes

Charcoal only. The light theme, its switch, the top bar, the toolbar with breadcrumbs, the footer and the phone drawer
all go (Take 1 was approved this way).

Desktop (wider than 600px): a side nav, 264px, with a hairline on its right (`--orbit-hairline`), full height and
sticky; the page scrolls beside it. Top to bottom:

1. "console" in Sacramento, 42px / 48px, links to `/`. Board size, no stroke.
2. The host switcher (when the person has a host): a 56px pill with a 1px `--orbit-border` outline. A 40px lilac circle
   (`--orbit-accent`, text `--orbit-on-accent`) with the host's first letter; the host's name (DM Sans 500, 15px); the
   role line (12px / 16px, `--orbit-text-2`); the up-down chevron from the board. It opens a list under it: the same
   squircle panel as the board (radius 33px, `corner-shape: squircle`, `--orbit-border`, the board's shadow in
   `--orbit-shadow`), one row per host, each a link to that host's Home (`/<hostId>`), with a 36px circle, name and
   role line. The current host's row has the `--orbit-border` fill and `aria-current="true"`.
   Behaviour: a disclosure. The button has `aria-expanded` and `aria-controls`; Escape and a click outside close it
   and Escape returns focus to the button; picking a host closes it. A person with one host still gets the pill and a
   one-row list (Take 18's new host).
3. The nav: 40px pills, radius 20px, 15px. The current one has the `--orbit-border` fill, weight 600 and
   `aria-current="page"`. Inbox carries the unread count as the board's lilac badge (22px, 12px, the number in
   Inverter), with `aria-label="<n> unread"`; reuse the polling in `inbox/link.tsx` (move it into a hook or make the
   link render as a nav pill) and `badge()` from `src/inbox.ts`.
4. A spacer, then the account row: a 52px link to `/account`, a 36px circle in `--orbit-fill` with the person's
   initials, their name (500) over "Account" (12px, `--orbit-text-2`).

Phone (600px and narrower, a media query on the viewport; the board's container query is the same width): the nav
turns into a bar at the top, as `Main.dc.html`'s rules do. First row: the host pill, growing, then the account circle at
44px with the name kept for screen readers only. Second row: the nav pills in one row that scrolls sideways (no
scrollbar), each with a 1px `--orbit-border` outline. The wordmark and the spacer are hidden. The page's padding becomes
20px 16px 48px. The host list opens under the pill, full width.

The page frame (`ui.module.css`, used by every page): padding 28px 48px 64px, content up to 1120px wide, 40px between
blocks; `h1` in Inverter 700, 28px / 36px; grey text `--orbit-text-2`. Leave `.container`, `.btn` and `.input` alone:
their pages restyle them in their own slices.

Colours come from `@orbit/tokens` (`--orbit-*` in `tokens.css`), never hex in the Console's CSS. Fonts as today
(Inverter for headings, buttons and numbers; DM Sans for text; Sacramento for "console").

Keep the skip link ("Skip to main content") and a visible focus ring on every link and button.

## Help

Not in this slice. Help opens the Support form, which is WEB23. The nav lists built pages only (owner, 19 Nov 2026).

## Routes

A host's pages sit under its id: `console/src/app/(console)/[host]/`. The id, not the slug: `/me` lists hosts by id
only (`contract/src/roles.ts`, `Team`), an id never changes when a host is renamed, and no API change is needed. The F42
plan says "under its slug"; this is the one place this plan departs from it. If the owner wants slugs, the API adds
`slug` to `Team` and this segment reads it; nothing else here changes.

- `[host]/layout.tsx` (new): reads `/me`. When `/me` answered and the id isn't one of the person's hosts, `notFound()`.
  When `/me` didn't answer, render the page anyway (the API still guards every read). No other chrome: the shell is
  `(console)/layout.tsx`'s.
- `[host]/page.tsx` (new): a placeholder until B38 and B48: the page header only, `h1` "Home", or "Today" for a venue
  host or a Desk seat. No other text.
- `(console)/page.tsx`: with a host, `redirect()` to `/<defaultHost>`; with none, today's Home in the new frame (`h1`
  "Home" and its grey line). B47 replaces the no-host page.
- `(console)/account/page.tsx` (new): `h1` "Account", then the board's "This account" block: `h2` "This account",
  Sign out as the glass button (`--orbit-glass-*`), and the grey line "Signs out of the Console on this browser." Reuse
  `sign-out.tsx`. It exists because the account row is now the only way to Sign out; B46 builds the rest of Account.
- `/inbox` and `/events/[id]` stay where they are. B40 moves the event page under `[host]`.

## Which host is current

Inside `[host]`, the one in the address (`useParams()` in the shell). Anywhere else (Inbox, Account, the event page),
`defaultHost(teams)`. The shell gets the teams the Galaxy way: `(console)/layout.tsx` reads `/me` once and passes a
promise the shell `use()`s (see `galaxy/src/app/shell.tsx`), inside Suspense so the frame renders first.

ponytail: outside a host's pages the switcher shows the default host, not the last one picked. Remember the last one
(a cookie set in `proxy.ts`) when someone with several hosts needs it.

## nav.ts

Move `console/src/app/nav.ts` to `console/src/nav.ts`, beside `inbox.ts`, so `node --test` can import it. Pure functions
only, no React, `import type` from `@orbit/contract`:

- `seatOf(team)`: `"admin"` (owner or admin), else `"desk"`, else `"lead"` (any `eventRoles` value `"lead"`), else
  `"crew"`.
- `roleLine(team)`: "Event host · Admin", "Venue · Admin", "Venue · Desk", "Event lead", "Crew". Venue is `kind ===
  "venue"`; every other kind is an event host. (Take 1's switcher shows "Crew on Sunday Jam"; the event's name comes
  when the event pages do, B41/B44, so this slice says "Crew".)
- `defaultHost(teams)`: the first team with an Admin seat, else the first Desk seat, else the first team, else null. In
  `/me`'s order.
- `navFor(team | null)`: built pages only.
  - No host: Home `/`, Inbox `/inbox`.
  - Event host, any seat but Desk: Home `/<id>`, Inbox. (An Event lead's and Crew's own event replaces Home in
    B40/B41.)
  - Venue Admin, or Desk: Today `/<id>`, Inbox.
- `isActive(item, path)`: a host's Home or Today, and `/`, match only their exact path; every other item matches its
  path and anything under it.
- `initials(name)`: first letters of the first and last words, upper case ("Sana Rao" → "SR", "Kabir" → "K"); none →
  "".

Later slices add their items (Events, Money, Team, Host page, Venue) to `navFor` as each page is built.

## Files

- `console/src/app/shell.tsx`, `shell.module.css`: rewritten as above.
- `console/src/nav.ts` (moved from `src/app/nav.ts`), new `console/src/nav.test.ts`.
- `console/src/app/(console)/layout.tsx`: pass the teams promise and the person's name to the shell; the top-bar
  `Account` goes.
- `console/src/app/(console)/[host]/layout.tsx`, `[host]/page.tsx`, `account/page.tsx`: new. `(console)/page.tsx`:
  redirect or no-host page.
- `console/src/app/(console)/inbox/link.tsx`: becomes the nav's Inbox pill (or a hook the shell uses).
- `console/src/app/layout.tsx`: drop the theme script, `data-theme` and `suppressHydrationWarning`.
- `console/src/app/globals.css`: drop the light block, `[data-scheme="dark"]`, the theme notes in the header comment,
  and the top bar, toolbar and footer sizes once nothing reads them.
- `console/src/app/login/login.module.css`: drop its light-theme rule.
- `console/src/app/ui.module.css`: the page frame, as above.
- `console/src/app/icons.tsx`: drop icons nothing uses any more; add the board's up-down chevron if you draw it as an
  icon.

Nothing outside `console/` changes. No new dependency.

## Tests

`console/src/nav.test.ts`, run by `pnpm --filter @orbit/console test`:

- an event host Admin's nav; a venue Admin's; a Desk's; an Event lead's; no host;
- which item is current: Home at `/<id>` is current there and not at `/<id>/events` or `/inbox`; Inbox at `/inbox`;
- `roleLine` for each seat; `defaultHost` (an Admin seat wins over an earlier Crew seat; none → null); `initials`.

## Done when

- `pnpm typecheck`, `pnpm --filter @orbit/console test`, `pnpm --filter @orbit/console lint` and
  `pnpm --filter @orbit/console build` pass.
- In the browser against a local API, signed in as someone with two hosts: desktop 1440 and 390 wide match
  `Main.dc.html` and `PhoneHome.dc.html` (the shell only; Home's content is B38). The switcher opens, closes on Escape
  and outside click, and moves between hosts; `/` lands on the default host; an id that isn't theirs shows Page not
  found; Account signs out. No console errors.
- One commit on `claude/web14-console-shell`; the PR names WEB14 and plan F42 (B37).
