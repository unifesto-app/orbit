# EVENT26: after the show, the host adds photos, a setlist or winners, and the next date

Covers P15.5. Status: this plan and Take 32 (Event Partner canvas, https://claude.ai/artifact/2TvNLdikrfTNuGJ9Si8smR)
were approved with every default, 30 Dec 2026 ("Approve all"). A1 is being built.

## Today

- **The board is right: nothing is built.** No table, contract field, route or screen for photos after an event, a setlist,
  winners or a next date. `app/src/kindSections.tsx` only says "no winners yet".
- An ended event's page already works: "Ended", no Book, Save or price. The app adds "Thanks for coming" with Loved it, for
  people who went, for a week.
- A host can still change an ended event's text and pictures, but not its date, place or tickets (`editRule`).
- A host can already message ticket holders for a week after the end (`AFTER`, `api/src/announcements.ts`).
- **An Event lead's seat ends when check-in closes, 3 hours after the end** (`doorClosed`). See decision 2.
- **The web event page has no Report.** The app's does. The Discover flow accepted Report on the web (its decision 17), but it
  isn't built. See decision 8.
- Accepted flows that touch this: Running hackathons 12 and 13 (how winners are given and shown); Performer profiles puts
  "Setlists and who played what" and show photos on a *performer's* page under Later. This task is the *event's* page only.

## Reuse

| Need | What exists |
|---|---|
| Resize, shape check, WebP | `contentImage` (`api/src/media.ts`), shapes `wide` (4:3) and `poster` (3:4) |
| Store, link, delete | `newKey`, `linkOf`, `drop`; the private bucket behind `/media` |
| Upload under the locks, undo on a refusal | `picture()` and `locked()` (`api/src/events/routes.ts`) |
| Who may | `seatOn` with `LEAD_TOO` |
| Picking and cropping | Event Partner `edit.tsx` (`centreCrop`), the Console's `edit/pictures.tsx` |
| Sheets, rows | `EditSheet`, `Group`, `OpenRow` (`host/src/launch/editSheets.tsx`) |
| Next date in a series | `events.series_id`, `series_index` |
| Next date for a one-off | Copy event (`POST /events/:id/copy`), already in both host tools |
| Page sections | App `Block`, `Fact`, `FactCard`; web `Part`, `Fact` |
| Reports and the queue | `POST /reports`, `fileReport`, HQ's Reports page |
| Staff removing one thing from an event | `/galaxy/events/:id/questions/:questionId/remove` (EVENT18), with its audit row |

## Who can, and when

| | Add and change | Remove |
|---|---|---|
| Admin | Yes | Yes |
| Event lead | While they have a seat: until 3 hours after the end | The same |
| Crew, Desk, performers on the event | No | No |
| Orbit staff (Events access, not on that host) | No | Photos and winners, with a reason |

- **Opens** when the event ends. **Adding and changing closes 30 days after the end**, the same as hackathon results. **Removing
  never closes.**
- Published events only. A draft or cancelled event has none. A paused or suspended host can't change anything, as today.
- Every date of a series has its own. Copying an event, or adding dates, copies none of it.
- If HQ moves an ended event back to the future, what was added stays stored and stops showing until it ends again.

## What each kind gets

| Kind | Photos | Next date | Setlist | Winners |
|---|---|---|---|---|
| Jams, Events, Fests | Yes | Yes | Yes | Fests only |
| Gaming, Sports, Run clubs | Yes | Yes | – | Yes |
| Hackathons | Yes | Yes | – | From EVENT31 |
| Comedy, Meetups, Workshops | Yes | Yes | – | – |

- **Setlist:** song names in order, one a line; up to 40 lines of 120 characters. "Song, who played it" is just typed. Names
  only, never lyrics. No links or audio.
- **Winners:** up to 10 rows of a place (30 characters, "1st" filled in) and a name (60), in order. The host is told to use a team
  or a first name. No prize money and no link to an Orbit account.
- One map in the contract, beside `DETAIL_KEYS`, decides this. A category changed later hides what no longer fits.

**EVENT31 (hackathon results).** The page reads one public field, `winners: { place, name }[]`, and draws one Winners section.
EVENT26 fills it from what the host typed. For a hackathon the API ignores typed winners, and EVENT31 fills the same field from
its published results, adding optional `project` and `link`. EVENT31 therefore builds no second section, and EVENT26 no judging.
Until then a hackathon shows its prizes, as now, and no winners.

## Photos

- **Up to 12 an event**, in the order added. Several can be picked at once. No captions, names, tags or reordering.
- **4:3 or 3:4, never cropped by the API**, as everywhere on Orbit; phones shoot both. Another shape is centre-cropped on the phone
  before it's sent, as posters are, and in the Console it's refused with the size to use.
- Up to 5 MB each. The phone makes it smaller first. Kept as WebP, at most 1200 wide; at least 800 wide for 4:3, 600 for 3:4.
- 60 uploads a day an event, so adding and removing in a loop stops.
- **Location is removed.** The API saves every image again from its pixels, which drops GPS, camera details and the file's name;
  the original is never stored. No test proves it yet, so this task adds one with a photo that has GPS.
- Shown two to a row, each as wide as its shape, so nothing is cropped and rows line up. A tap opens it full screen.
- They stay as long as the page does.

**Photos of people.** Our reading, for the lawyer to correct:

- A recognisable face is personal data. The host decides to post it, so the host needs the person's OK. Orbit stores and shows it.
- **Before the first photo on an event, the host ticks "Everyone clearly shown is OK with it, and no one is under 18."** The API
  refuses an upload without it. Who added each photo and when is kept, which is the record of that tick.
- **No recognisable under-18s at all** until the lawyer answers. A parent's OK is hard to check, and hosts can bring under-18
  guests.
- Orbit never names, tags or recognises anyone in a photo, and never uses these pictures in its own marketing or posts.
- Ticket buyers should know beforehand. Orbit's own event terms gain one line: "The host may take photos and put some on this
  page. Ask them, or Orbit, to take one down."
- `heyorbit.in/privacy` › Photos changes to cover them.
- **All photo work sits behind a `PHOTOS` switch on the server, off until the lawyer answers**, as booking questions do. Setlist,
  winners and next date don't wait.

**Reporting and taking down.**

1. Every photo has Report, in the app and on the web. Two new reasons, for photos only: "I'm in this photo" and "Someone under 18".
2. **Either of those two hides the photo at once**, until staff decide. Any other reason leaves it up.
3. The report goes to HQ's Reports with the photo beside it. Staff choose **Remove photo** or **Keep it**. A kept photo comes back,
   and the same reason can't hide it again by itself; a new report still reaches staff.
4. The host sees "Reported. Orbit is checking" on it, never who reported it. It can remove the photo, not put it back.
5. Someone with no Orbit account writes to hello@heyorbit.in; the web's Report says so. Staff can remove any photo from the event's
   HQ page with no report.
6. **A removed or hidden photo must really go.** Today Cloudflare keeps any image for a day. Photos get their own `photos/` path
   with a one-hour cache. Removing deletes the file. Hiding moves it to a new secret link, which only staff and the host's team
   are given, so staff can still judge it while the public link stops working. Either way it's gone everywhere within an hour,
   apart from copies people saved.

Limits stay at 10 reports a day a person. The terms already promise action within 24 hours and that whoever posted it can be
removed; HQ can suspend the host.

## The next date

- **A series: by itself.** The soonest later date that's published, not cancelled and not started. The host does nothing. When its
  last date has passed, it works as a one-off.
- **A one-off: the host picks** one of its own published, upcoming events, or none. "New event" beside the list opens Copy event,
  and the copy can be picked once it's published. Nothing is guessed, as the host's soonest event may be nothing like this one.
- The page drops it by itself once that event starts, is cancelled or can't be opened.
- A link-only event can be picked only from a link-only page. A public page never shows a private link.
- Someone under 21 isn't shown a 21+ next date, as in lists.

## Who is told

**Nobody, by default.** No push, email or inbox row for photos, setlist, winners or the next date.

- "Thanks for coming" already goes out the morning after and opens this page, as does Home's bubble for a week.
- A host that wants to say "Photos are up" sends it from Messages, open for a week and capped a day as now.
- Followers already hear about the next event when it's published.
- The host's own cue is the "After the show" part of the event in Event Partner and the Console.
- One exception: when Orbit removes a photo or winners, the host's Admins get an inbox row with the reason. No push or email.

## What the page shows

- **App:** the next date is a row under When and Where. Photos come right after "Thanks for coming", then Winners or Setlist, then the
  rest as now. The poster stays on top.
- **Web:** the next date sits with the facts, with a "See next date" button where Book was. Photos, Winners and Setlist lead the
  sections.
- Nothing added: exactly today's page. No empty sections.
- Anyone who can open the page sees it all. Link-only events stay out of search. On a 21+ event, someone known to be under 21 doesn't
  see the photos. Search engines get no photo markup, and the share image doesn't change.

**Older builds.** Older Orbit apps ignore the new fields and show today's page. Older Event Partner builds have no "After the show".
An older HQ app shows a photo report as a report on the event, without the new reason's words, so HQ goes out first.

## Data and API

**One migration**, additive; its number is taken at merge.

- `event_photos`: id, event, link, shape, tone, added by, added at, hidden at, removed at, removed by,
  the new link its file still has to move to, and the links whose files still have to be deleted (`trash`). At most 12 an event
  that aren't removed, checked under the event's lock. Removing deletes the file and keeps the row: clearing a report's photo
  could break the one-open-report rule, and the row records who ticked and when.
- `events.after` (jsonb, default `{}`): `setlist`, `winners`. `events.next_event_id`: null, or an event on the same host; cleared if
  that event is deleted.
- `reports.photo_id`: null, or the photo. The one-open-report rule becomes one a person a photo.

| Route | For |
|---|---|
| `GET /events/:id/after` | The host's own view: photos with their state, setlist, winners, next date, what can be picked, until when |
| `POST /events/:id/photos` | One image and `agreed`. The clients send several one by one |
| `DELETE /events/:id/photos/:photoId` | Any time, whatever becomes of the event |
| `PUT /events/:id/after` | Setlist, winners and next date; only what's sent changes |
| `GET /public/events/:slug` | Adds `photos`, `setlist`, `winners`, `next`, all optional, only once it has ended |
| `POST /reports` | Takes `photoId` with `eventId` |
| `POST /galaxy/events/:id/photos/:photoId/remove`, `/winners/remove` | Staff, with a reason, in the audit log |

Resolving a photo report says whether to remove or keep: the body carries `photo: "remove"` with resolve and `photo: "keep"` with
dismiss. Without it, or with the other one, it's a 409 and nothing changes, so an HQ build from before photos can't act on one by
mistake. Remove closes every open report on the photo. Keep also needs `seen`, the reasons staff read (missing: the same 409): if an open
report has any other reason, even one that lands during the decision, it's a 409 `newReason` and nothing changes. The report's detail lists the reasons of all of them, to show beside the
buttons. **Keep is by reason:** a dismissed report stops only its own reason from hiding that photo again; nothing is stored on the
photo for it.

**Files.** The change that hides or removes a photo writes what must happen to its files in the same transaction. It's done
right after the commit, and what fails is tried again every minute until it works: a hidden photo is off the page at once even if its
file can't move yet.

An Event lead picks the next date from public events only; an Admin may also pick a link-only one, from a link-only page.

Every write reads the seat again, and all but a removal the status and the clock, under the event's lock.

Tests that must be there: 1 minute before the end and 30 days after; the 13th photo, and two uploads racing for the 12th; a lead
after the door closes; GPS gone; no `agreed`; a hidden photo's link; keep, then the same reason again; a series whose next date is
cancelled; a next event made private; a hackathon's typed winners ignored; copy and add dates carry nothing.

## Build, after approval

| PR | What | Review |
|---|---|---|
| A1 | API and contract: setlist, winners, next date, photos behind `PHOTOS`, reports, staff removal, migration | Fable (locks, timing) |
| A2 | HQ web and HQ app: the photo on a report, Remove or Keep, photos on the event's page | Sonnet |
| A3 | Event Partner: "After the show" and its sheets | Sonnet |
| A4 | The Console: the same on the event's Overview | Sonnet |
| A5 | The web event page, its photo viewer and Report; the privacy text | Sonnet |
| A6 | The Orbit app's event page, viewer and Report | Sonnet |

A1 merges first, once EVENT25 and EVENT27 have, as all three touch `api/src/events` and `contract`. A2 to A6 share no files.

**Order out:** deploy the API, HQ web, the Console and the web together, with `PHOTOS` off. Then builds of HQ, Event Partner and
Orbit. Setlist, winners and next date work from that deploy. Once the lawyer answers and all three builds are out, set `PHOTOS=on`.
Event Partner's iOS photo question says "for event posters", so it changes to "for event pictures" and needs a prebuild.

## Not in this task

- Photos from people who went. Videos. Captions, tags and reordering.
- Photos, setlists or wins on a performer's or host's own page (Performer profiles, Later).
- Report for the whole event on the web page; only photos get it here.
- Certificates, brackets, scores and prize payments.
- Play Partner.

## Owner decisions

1. **What each kind gets.** Default: the table above. Alternative: every kind can add both a setlist and winners.
2. **The Event lead.** Default: as their seat works now, so until 3 hours after the end; Admins carry on. Alternative: let a lead add
   and remove here for 7 days, which means a seat that outlives the door for this alone.
3. **When it opens and closes.** Default: from the end, for 30 days; removing never closes. Alternative: from the start, so a three-day
   fest can post on day one.
4. **How many photos, and which shapes.** Default: 12, in 4:3 or 3:4. Alternative: 4:3 only, for one tidy grid, but every upright phone
   photo is cropped.
5. **Who sees the photos.** Default: anyone who can open the page. Alternative: only people who went. Safer for the people in them,
   but nobody new sees what the night was like.
6. **Consent. (Lawyer)** Default: the host's tick once an event, the terms line, and photos off until the lawyer answers. Alternative:
   turn photos on with the tick now.
7. **Under-18s. (Lawyer)** Default: none recognisable, not even with a parent's OK. Alternative: allowed when the host says a parent
   agreed.
8. **A report on the web.** Default: signed in, into the same queue, or by email without an account. Alternative: email only, which is
   less to build but nothing is hidden at once.
9. **Hiding at once.** Default: "I'm in this photo" and "Someone under 18" hide it until staff decide. Someone could misuse this to
   blank a photo for a while; the 10 a day limit and "Keep it" hold that down. Alternative: it stays up until staff decide.
10. **A one-off's next date.** Default: the host picks, or none. Alternative: show the host's soonest event by itself.
11. **Telling people.** Default: nobody. Alternative: one inbox row, no push, to people who went, when the first photos go up.
12. **Hackathon winners.** Default: wait for EVENT31. Alternative: let the host type them now, as in Sports. EVENT31 would then replace
    them, and the names would show without the team's say, which the accepted flow asks for.

**For the lawyer** (to add to NB7 once approved): 1) is the host's tick enough consent for faces, and must it be shown to the people?
2) may under-18s ever show, and what proof of a parent's OK is needed? 3) who answers for a photo under the DPDP Act, the host or
Orbit, and should the host agreement say so? 4) which takedown times apply to a photo someone objects to, and is 24 hours enough?
5) are the terms line and the privacy text enough? 6) may a winner's name be shown without their own say?
