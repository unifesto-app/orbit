# WEB23: Console Inbox, Account and Help (plan F42, B46; PM H15.2)

The Inbox in the new look (Take 9: Inbox.dc.html, CrewInbox, DeskInbox), the rest of Account (Account.dc.html,
AccountDelete.dc.html) and a Help page with Write to us (H15.2; no board). Boards:
docs/context/artifacts/console-canvas/indigo/project (main checkout). Every route exists: GET /me/inbox, POST
/me/inbox/read, GET and PUT /me/notification-settings, GET /me/invites, POST /invites/:id/accept, GET /me/security,
POST /hosts/:id/leave, GET and POST /me/deletion, POST /me/deletion/keep, POST /me/fresh, POST /auth/code, GET and POST
/me/support. **No API or contract change**, at the price of the board lines corrected below.

## What's there today (WEB14, WEB15)

- **Inbox** (`(console)/inbox/`): one container, rows of from · kind · time over the text, Mark all read, seen-on-view,
  Older/Newest, the nav badge (`useUnread`). Reads app `launch` only, for everyone. **Restyle**, plus invites, the day
  groups, the aside and the apps by seat (new).
- **Account** (`(console)/account/page.tsx`): the h1 and Sign out. **Everything else is new.**
- **Shell**: no Help link. **New**: Help above the account row (the board's nav), to `/help`.
- **Help**: nothing. **New.**

## Who sees it

Everyone signed in: all three pages are the account's, not a host's. The Console already signs in Desk, Event lead and
Crew (nav.ts `seatOf`; their Home is a header alone till WEB25), and today shows them the `launch` inbox, which holds
nothing of theirs. From here the Inbox reads the apps the person's seats use (contract `inboxApp`):
`launch` for an Admin of any host and an Event lead (and for someone with no seat); `station` for an Admin or Desk at a
venue; `crew` for Crew on an event. One app: the board as drawn. More than one: glass pills over the list (**Event
Partner**, **Play Partner**, **Crew**; `?app=`), one app's messages at a time, so the cursor, the count and Mark all
read stay the API's own. The nav badge is the apps' unread added up.

## Calls made here (the board against the API)

- **A row is one line, not a title over a line.** The API keeps only the line (`text: line || subject`,
  api/src/notification-emails.ts:484), so "Your payout is on its way" never reaches the inbox. The row shows `text`,
  then the meta, as Event Partner does.
- **Pictures.** `picture` is read from `opens` (api/src/me-notifications.ts:45), and host kinds open nothing
  (contract/src/notifications.ts:44, `targetOf` → null), so every Event Partner row comes with `picture: null`. Drawn:
  `picture.host` → its logo or first letter; `picture.event` → its poster at 3:4 (36 × 48; the API's poster is the 3:4,
  contract/src/events.ts:267, not the board's 4:3); else the first letter of `from` when it isn't "Orbit"; else the orb.
- **Rows aren't links**, for the same reason (no id to go to). One is: `opens.to === "help"` (supportReply) → `/help`.
- **Invite line.** GET /me/invites sends no date (api/src/roles/routes.ts:273), so "invited yesterday, 13 days left"
  reads the role alone: "Admin", "Desk", "Event lead on <event>", "Crew on <event>" (asked with `?events=1`).
- **After Accept.** Desk and Crew start at once (routes.ts:281, `status: "started"`): "You're in." Admin and Event lead
  wait (`"accepted"`): "Accepted. The Admin who invited you confirms it's you, then you're in."
- **Quiet hours** holds only pushes that can wait (`level: "low"`, api/src/notifications.ts:246), and no host message
  is one. Its note reads as the host app's: "10 PM to 7 AM. Holds pushes that can wait, in every Orbit app."
- **Leave** works for a seat on the host itself (Admin, Desk). A seat on one event has no leave route (access.ts:111
  `seatOf` wants no event; DELETE /events/:id/team/:seat answers "Ask an Admin to take you off this event."), so the
  board's Leave on "Crew on Sunday Jam" is left out. /me carries no event titles, so that row reads "Crew" or "Event lead".
- **Deletion signs every device out at once** (api/src/auth/deletion.ts:84) and runs 30 days on. The board's "Until then
  you can keep it" becomes: "Every device signs out now, and the account goes from every Orbit app on 22 January 2027.
  Sign in before then to keep it." (the site's words; the day is today + 30, `GRACE_DAYS`).
- **Confirm it's you** is a code only: the Console has no passkey or Google sign-in. A sign-in under 10 minutes old is
  already fresh (sessions.ts:76), so that step is skipped, never the last question.
- **Set to be deleted already** (signed back in, chose Not now; not drawn): the section reads "Set to be deleted on
  <day>." with **Keep my account**, as the site.
- **Help** follows Event Partner's approved Help screen (host/src/app/help.tsx): the conversation, then Write to us.
  The reply's notice says only "Open Help and support in the app to read it.", so the page must show the thread.
- **No event picker** (H15.2's "picks an event"): `NewSupportMessage` is `{app, body}`. The placeholder asks for it.

## Reads (server, in parallel; each page starts from `me()`)

- **Inbox**: `me()`, GET /me/inbox?app=&before=, GET /me/invites?events=1, GET /me/notification-settings.
- **Account**: `me()`, GET /me/security, GET /me/deletion.
- **Help**: `me()`, GET /me/support?app=.

`me()` failing → the h1 and one line, `role="alert"`, nothing else from that page (Account still shows Sign out):
"Your inbox didn't load. Reload to try again." / "Your account didn't load. …" / "Help didn't load. …". Another read
failing shows the same line in its own section; the rest draws.

## Inbox: `/inbox` (Inbox.dc.html)

**Header**: h1 "Inbox"; **Mark all read** (glass pill) while that app has unread. The app pills under it when there
are two or more.

**Invites** (a section, only with any): the host's first letter, its name, the role line, **Accept** (glass pill).
Accepting → the line above in place of the pill (`role="status"`, focus on it); "started" also revalidates the layout
(the switcher gains the host). Refused → the API's message in `--orbit-warn`.

**Messages**: h2 per group, **Today**, **Yesterday**, **Earlier** (India days). A row: the unread dot (`aria-label`
"Unread"), the picture, `text` (600 unread, 400 read; through `Figs`), the meta in grey: time · kind · from (from left
out when "Orbit"). Time: Today "4:08 PM"; Yesterday "Thu 10 Dec, 9:00 PM"; Earlier "Sat 5 Dec". Kind: `kindLabel`,
with the board's two words, slotBooked "New booking", slotCancelled "Booking cancelled". Read on view, dots till the
next visit, as today. **Older** / **Newest** as today. None: h2 "Nothing yet"; none older: "No older messages."

**Aside · Your hosts** (three `role="switch"` buttons, each labelled; sent alone on flip, flipped back with "Couldn't
save that. Try again." on a no):
- **Push** (`push.yourHosts`): "To Orbit Event Partner" (the apps of their seats, joined). With the account's `push`
  off: "Push is off for this account. Turn it on in the Orbit app."
- **Email** (`email.yourHosts`): "To <email>"; no email: "No email on this account".
- **Quiet hours** (`quiet`): the corrected note.
- Under them, by app: "Messages about your hosts, their events and their team always reach this Inbox." / "Bookings
  and cancellations at <venue> always reach this Inbox." ("your venues" with several) / "Messages about your role always
  reach this Inbox."

**Aside · Always sent** (plain lines): with any Admin seat the board's six; otherwise "Sign-in codes and account
changes", "Invites to a team", "Replies from support".

## Account: `/account` (Account.dc.html, AccountDelete.dc.html)

**Head**: initials, the name, "One account for every Orbit app".

**Ways in** (rows label left, value right; only what the account has): Phone, Email, Google (its email), Apple (its
email), Passkeys (the count). "Change these in the Orbit app, under Account, Sign-in and security."

**Your hosts** (/me's teams): first letter, name, role ("Owner · Admin", "Admin", "Desk", "Event lead", "Crew"),
**Leave** for an Admin or Desk who isn't the owner. Leave asks in place: "Leave <name>?" **Leave** **Cancel**. Done →
revalidate the layout; "You left <name>. Its Admins have been told." (`role="status"`, focus on it). Refused → the
API's message. Under the list: "The owner can't leave. Ask Orbit to change the owner first." (with an owned host);
"An Admin takes you off an event." (with an event seat). No hosts: the section is left out.

**This account** (aside): **Sign out** (as today) and "Signs out of the Console on this browser."; **Delete account**
(a quiet pill) opens the section below and moves focus to its h2.

**Delete your account?** (in place, under Your hosts)
- The corrected line, the day through `Figs`.
- Blockers, each a line: "Archive <name>, the host you started" with the link "Needed before it can go · on its Host
  page, under Status" → `/<hostId>/page-settings`; "Give Staff to someone else first".
- Three lists from GET /me/deletion, as sent: "What is deleted", "What is wiped from what stays", "What is kept".
- **Confirm it's you** (off, `aria-disabled` and `aria-describedby` the blockers, while any) and **Not now**.
- Confirm it's you → fresh already (`security.fresh`): straight to the question. Else a code goes to the phone on
  WhatsApp (else the email) through Turnstile, as sign-in; the section becomes "Confirm it's you" / "On WhatsApp to
  +91 98765 43210" / six cells / Send a new code / Cancel; the code → POST /me/fresh. `held` (403): the API's message,
  and the code goes to the email if there is one.
- The question, always last: "Delete your Orbit account?" **Yes, delete it** **Not now**. Yes → POST /me/deletion.
  `needsFresh` (the 10 minutes ran out) → back to the code; `blocked` or `pending` → refresh, the page shows it.
- Done: the action forgets the cookies; the browser keeps the day in sessionStorage and loads `/login` as a new page,
  which says once "Your account is set to be deleted on <day>. Sign in before then to keep it." Sign-in's "Keep your
  account?" is already built.

## Help: `/help` (no board; Event Partner's Help in the house look)

h1 "Help". "Write to us about anything. Orbit replies here, and tells you when it does." **Your messages** (the latest
thread, oldest first; each the words, then "You" / "<name> from Orbit" / "Orbit" and the time). A labelled textarea
"Write to us" (max `SUPPORT_BODY_MAX` 2000; placeholder "What happened? Name the event or the day if it's about
one."), **Send** (glass pill, off while empty or sending). Sent → the field clears, the thread reloads, "Sent."
(`role="status"`, focus on it). 429 and the rest: the API's message. `app`: `station` when every seat is at a venue,
else `launch`. Crew only (no `crew` in `SupportApp`): the line "Ask the event's lead, or write to Orbit from the Orbit
app's Help." and no form, as Orbit Crew.

## What runs, and what can't be undone

| Action | Call | Undone by |
| --- | --- | --- |
| Mark read | POST /me/inbox/read | nothing; harmless |
| Flip a switch | PUT /me/notification-settings | flipping it back |
| Accept | POST /invites/:id/accept | Leave (host seats); asks nothing first, as the board |
| Leave | POST /hosts/:id/leave: ends the seat and their event seats there, tells the Admins | **nothing** (a new invite): confirm in place |
| Send a code | POST /auth/code | nothing to undo |
| Confirm it's you | POST /me/fresh | lapses in 10 minutes |
| Delete | POST /me/deletion: ends **every** session now, tells the account, deletes on day 30 | signing in and Keep, for 30 days; the sign-out **can't**: code, then the question |
| Keep my account | POST /me/deletion/keep | asking again |
| Send to support | POST /me/support (20 a day) | nothing |

## Writes ("use server")

- `inbox/actions.ts`: `markRead(app, ids?)`, `unreadCount()` (as today, per app), `acceptInvite(id)`,
  `setSwitch(key, on)`.
- `account/actions.ts`: `leaveHost(host)`, `confirmFresh(via, code)`, `deleteAccount()`, `keepAccount()`.
- `help/actions.ts`: `sendSupport(app, body)`.

Every id through `isUuid`; `app` in the person's own apps; bodies through `InboxRead`, `NotificationSettingsBody`
(key one of the three), `FreshCheck`, `NewSupportMessage`. Each returns `{ ok: true }` or `{ ok: false, message, code? }`.

## Files

- `console/src/nav.ts`, `nav.test.ts`: nothing in `navFor`; Help is the shell's own link.
- `console/src/app/shell.tsx`, `shell.module.css`: Help above the account row; at 390 with the nav pills.
- `console/src/inbox.ts`, `inbox.test.ts`: the apps by seat, day groups, time and kind words, picture, switch notes.
- `console/src/app/(console)/inbox/`: `page.tsx`, `inbox.module.css` (restyle), new `invites.tsx`, `switches.tsx`;
  `actions.ts`, `read.tsx`, `link.tsx` take the app.
- new `console/src/account.ts`, `account.test.ts`: ways rows, host rows and who may leave, blocker words, the day,
  where the code goes, the delete steps.
- `console/src/app/(console)/account/`: `page.tsx`, `account.module.css`, new `hosts.tsx`, `delete.tsx`, `actions.ts`.
- new `console/src/app/(console)/help/page.tsx`, `form.tsx`, `help.module.css`, `actions.ts`.
- `console/src/app/login/form.tsx`: export `Code`, `Alert`, `useTurnstile`; the set-to-be-deleted line.

House rules as WEB22: `--orbit-*` only, figures through `Figs`, open sections (no card in card, no icon in a row's
box, no eyebrow), glass pills, 390 wide (the aside under the list), labels tied to inputs.

## Tests

`inbox.test.ts`
- Apps: event Admin → launch; venue Admin → launch and station; Desk → station; Crew → crew; no seat → launch.
- Day groups and times across the India midnight; the two kind words.
- Picture: host, event, the letter of `from`, the orb for "Orbit".
- `readBody` takes an app of theirs only.

`account.test.ts`
- Ways: only what's there; passkeys as a count.
- Hosts: the owner can't leave; Admin and Desk can; an event seat can't.
- Deletion: off while they own a live host; the blocker's words and link; the day is 30 days on.
- Steps: fresh skips the code; `needsFresh` → phone, else email; `held` → email; the question is never skipped.

## Done

Types, the Console tests, lint and build pass. In the browser on a production build against a local API with seeded
data, at 1440 and 390, as an event host's owner, a second Admin, a Desk and a Crew: the Inbox matches the boards but for
the calls above; an invite accepts both ways; each switch saves and shows after a reload; Leave asks, then the host is
gone from the switcher; the owner has no Leave; with a live owned host Confirm it's you is off and its link opens the
Host page; on a throwaway account the code, the question, the sign-out and the line on sign-in; Keep my account brings
it back; a message to support shows in the thread and in HQ's Support.

## Calls (23 Dec 2026)

Two PRs. **WEB23a: Inbox and Account** is built now with the defaults below. **WEB23b: Help** waits on the owner,
because it has no board and a page isn't built before its take is approved. The Help sections above stay as the draft
for it.

Taken with their defaults (each follows what the API does today; none changes the API):

1. **Several apps in one Inbox**: pills, one app at a time (default), or one merged list (three reads and three
   cursors a page).
2. **Rows as the board** (a title over the line, posters and logos, links to Money, Team and Host page; "13 days left"
   on an invite) need the API to keep the subject and send the host and event ids and the invite's date. Default: ship
   with the corrected rows now, and add an API slice for it after, which Event Partner and Play Partner gain from too.
3. **Leaving one event** (the board's Leave on a Crew row) needs a new route. Default: left out; an Admin takes them off.
4. **Quiet hours** governs no host message. Default: keep the switch with the host app's words; or drop it here.
5. **Help** (asked of the owner): no board. Either Event Partner's Help in the house look with no take first, or a
   take drawn first. Until then WEB23a has no Help link.
6. **The event picker** in H15.2. Default: none (the API has no field); the placeholder asks for the event.
7. **Crew and Help**: Default: the Orbit Crew line and no form; or send Crew's messages as Event Partner's.
