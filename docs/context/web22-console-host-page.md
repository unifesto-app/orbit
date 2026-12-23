# WEB22: Console Host page (plan F42, B45; PM H2.1, H2.2, H2.3, Console half)

A host's own page settings, from Take 8 (HostPage.dc.html): pictures, name with its verified warning, link, about,
kind, city, website, who can find it, followers, status, and the owner's Pause and Archive with "Not yet".
Board: docs/context/artifacts/console-canvas/indigo/project/HostPage.dc.html (main checkout). Every route exists:
GET and PATCH /hosts/:id (`HostPage`, `EditHost`), PUT /hosts/:id/logo and /banner (multipart, field `image`),
GET /hosts/:id/closing (`HostClosing`, owner only), POST /hosts/:id/pause | resume | archive | restore (owner only),
GET /hosts/:id/stats (`followers`, `newFollowers`).

## Who sees it

Any host's **Admin** (event host or venue). Everyone else: Page not found. The nav gains **Host page** after Money
(after Home for a venue, until WEB25 adds its own pages); Team (WEB21) will sit before it when built, as the board's nav.

## Calls made here

- **Ask Orbit to verify** waits on EVENT23 (no route yet): left out. Not verified reads "Not verified" alone.
- **No date on Verified**: the API keeps none, so the board's "Orbit checked Punchline on Mon 23 Nov" reads "Verified"
  with no line under it.
- **Banner size**: the API's own floor is 1200 × 900 (its errors say "Make it 1200 × 900"), so the line reads "4:3, at
  least 1200 × 900", not the board's 1600 × 1200.
- **City**: the service area is all India, so City is a text field with a datalist over `allCities` (contract
  cities.ts), not the board's five pills. The API refuses a name not in the list ("Pick a city from the list").
- **Kind**: an event host picks from `HOST_KINDS` less `venue`, as pills (the board's style). A venue host's kind reads
  "Venue", not changeable here.
- **Pause and Archive** confirm in place, like Request payout: "Pause <name>?" / "Its page and events stop showing
  till you resume it." with **Not now** and **Pause**; "Archive <name>?" / "It closes till you restore it." with **Not
  now** and **Archive**. Resume and Restore need no confirm.
- **Remove a picture** isn't on the board: left out (DELETE exists).
- **Fee plan** isn't here: it's on Money (WEB20).

## Reads (server, in parallel)

`GET /hosts/:id` (HostPage), `GET /hosts/:id/stats` (followers), and for the owner `GET /hosts/:id/closing`. Any failing
(not 404) → the h1 and one line, `role="alert"`: "Your host page didn't load. Reload to try again." (as Money).

## The page: `/<host>/page-settings` (plan F42's path) (HostPage.dc.html, top to bottom)

**Header**: h1 "Host page"; **View page** (a glass link pill to `https://heyorbit.in/h/<slug>`, new tab, as Home's link);
**Save changes** (glass pill, off until something changed and every field is valid).

**Save**: PATCH with only the fields that changed (EditHost is partial; checked with `EditHost.safeParse` in the
action first). A verified host whose name changed gets the confirm first, in place under the header: "Change the
name?" / "A new name loses the verified tick till Orbit checks it again." / **Cancel**, **Change it**. Done →
`revalidatePath`; the line "Saved. The page shows it now." (role="status") until the next edit. Failed → the API's
message in `--orbit-warn` under the header (409/400 messages are the API's own; a throw: "Couldn't save. Try again.").

**Pictures** (a section, two rows):
- **Banner**: the picture (4:3) or an empty 4:3 box; "Banner" / "4:3, at least 1200 × 900"; **Replace** (or **Add**).
- **Logo**: the picture (1:1, round) or the name's first letter; "Logo" / "1:1"; **Replace** (or **Add**).
- Under both: "Orbit never crops: a picture in another shape is turned away."
- Replace opens the file picker (`accept="image/jpeg,image/png,image/webp"`); the upload goes at once (no Save):
  a server action takes the FormData's file, checks size (≤ `PHOTO_MAX_BYTES`) and type, and sends it as multipart
  (field `image`) to PUT /hosts/:id/logo | banner. While it goes, the pill reads "Uploading". The API's 400/413/503
  message shows under that row in `--orbit-warn`. Done → `revalidatePath`. Server Actions take 1 MB by default:
  raise `experimental.serverActions.bodySizeLimit` (or the Next 16 equivalent; check node_modules/next) to 5 MB + room.

**About**:
- **Name** (max 100). When verified, under it: "A new name loses the verified tick till Orbit checks it again."
- **Link**: "heyorbit.in/h/" + the slug field (lowercased as typed). Under it, the first that holds: "Lowercase
  letters, numbers and single hyphens, at least 3." (invalid); "The old link heyorbit.in/h/<old> still leads here."
  (changed); else "Old links still lead here if you change it." A 409 slug taken shows the API's message here.
- **What you do** (about; textarea, max 2000; empty sends null).
- **Kind** (pills, as above).
- **City** (text + datalist).
- **Website** (optional; https only; empty sends null). Invalid: "Use a link that starts with https://".

**Who can find it**: two pills **Public** / **Link only** (visibility public / private); the line under: Public "Shows in
search and Discover, and people can follow it."; Link only "The page is hidden, and its events open only by link.
Search and Discover leave them out." Saved with the rest. View page shows only for a public, live host.

**Followers**: "1,204" (Inverter) "Followers" · "36 new this week" (left out at 0).

**Status** (rows label left, value right):
- **Status**: Live / Paused / Archived / Suspended; Suspended adds its `suspendReason` under it.
- **Verified** / **Not verified** (the tick word, as the board).
- The owner's moves, by status: live → **Pause host**, **Archive host**; paused → **Resume host**, **Archive host**;
  archived → **Restore host**; suspended → none (staff's). When `closing.busy`, Pause and Archive are replaced by a
  "Not yet" pill (not a button) and the line "Pausing or archiving waits till every booking has ended and no refund or
  payout is open. Only you, the owner, can do it." A 409 busy from the API shows the same.
- The Link only and busy lines differ from the board's on purpose (review, 23 Dec): the board's words didn't match what
  the API does. GET /public/hosts/:slug serves only public, live hosts, so a private host's page is hidden from everyone
  and only its events open by link; pause and archive also wait on open payouts and venue slot bookings.
- An Admin who isn't the owner: no moves; the line "Only the owner can pause or archive it."

## Writes: `console/src/app/(console)/[host]/page-settings/actions.ts` ("use server")

`saveHost(host, changes)`, `uploadPicture(host, which, form)`, `moveHost(host, action)`. Check every id with `isUuid`,
`changes` with `EditHost`, `which` in ["logo","banner"], `action` in the four. Each returns `{ ok: true }` or
`{ ok: false, message }`; revalidatePath on done.

## Files

- `console/src/nav.ts`, `nav.test.ts`: Host page for any Admin.
- new `console/src/hostpage.ts`: the pure parts (changed fields only, valid, the slug/name/website lines, the moves by
  status/owner/busy, followers line).
- new `console/src/hostpage.test.ts`.
- new `console/src/app/(console)/[host]/page-settings/page.tsx`, `page.module.css`, client `form.tsx` (fields, Save, confirm),
  `pictures.tsx`, `status.tsx`, `actions.ts`.
- `console/next.config.ts`: the Server Action body limit.

## Tests (console/src/hostpage.test.ts)

- Only changed fields are sent (name trimmed; about/website empty → null; unchanged → nothing, Save off).
- The name warning shows for a verified host only; the confirm only when a verified host's name changed.
- Slug lines: invalid, changed, unchanged.
- Website: https only.
- Moves: each status for the owner; busy replaces Pause and Archive with Not yet; not the owner gets none.

## Done

Types, the Console tests, lint and build pass. In the browser on a production build against a local API with seeded
data, as the owner and as a second Admin, at 1440 and 390: the page matches HostPage.dc.html; a rename of a verified
host asks first and the tick goes; slug, about, kind, city, website and visibility save and show after a reload; a
logo and a banner upload (or the API's message when media isn't set up locally); Pause then Resume; with a booking
ahead, Not yet shows.
