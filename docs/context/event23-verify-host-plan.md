# EVENT23: a host asks Orbit to verify it

Covers H2.6 and T4.1's verify half. Status: plan and Take 29 (Event Partner canvas) wait for the owner, 30 Dec 2026.
No feature code is written.

## Today

- Staff verify and unverify a host from its HQ page: `POST` and `DELETE /galaxy/hosts/:id/verify`
  (`api/src/hosts/routes.ts`). Verify carries the name staff saw and is refused if the host was renamed since. Staff on
  the host's team, invited to it or gone from it in the last 30 days are refused, the platform owner aside.
- A rename takes the tick off in the same write (`PATCH /hosts/:id`). Event Partner and the Console warn first.
- `hostVerified` and `hostUnverified` already reach every Admin by push, inbox and email.
- A host can't ask. The Console says "Not verified" with nothing to press, and Event Partner shows only a tick beside the
  name. The board's note about `host/src/app/(launch)/team.tsx` is out of date: the file no longer mentions a missing route.
- HQ's Requests (`event_requests`) holds people asking to become a host. **Approving one creates a host**, one may wait
  per person, and `host` is what they typed.
- The tick is only a badge. No payout, fee or listing depends on it.

## Reuse: the same queue, a second kind

Verify asks go in `event_requests`, on HQ's Requests page, as a new `kind`: `host` (all of today's rows) or `verify`.

- **Verify** in the queue calls the staff route that exists. That route also closes the host's open ask, in the same
  transaction, so verifying from the host's own page answers it too.
- **Decline** calls the queue's decline that exists, with the reason the host reads.
- **Approve** and **Ask for changes** answer "nothing here" for a verify ask, so none can ever create a second host.
- Every other reader of the table gets `kind = 'host'`: the list, the person's own request (read, edit, withdraw), the
  5-a-day count and the Dashboard's count. This is the main risk of sharing the table; each gets a test.

Not chosen: a table of its own. It avoids those filters but repeats the statuses, decline, audit, messages and HQ page.

## Rules

| | |
|---|---|
| Who asks | Any Admin of the host. An Event lead or Crew sees neither the row nor the reason. |
| What must be there | The host is live, its page is public, and it has a logo and an about. |
| What it sends | One https link that is the host's own: its website or a public profile. Filled in from the host's website if there is one. |
| How Orbit knows it's theirs | The host puts its Orbit link (`heyorbit.in/h/…`) on that page. Staff open the link and look. Without this, anyone could send someone else's Instagram. |
| Not collected | No ID, document, photo, phone number or free text. |
| Waiting | One open ask per host, whoever sent it. A second answers 409. |
| Asking again | Straight after a decline. At most 3 asks per host in 30 days. |

The API never opens the link itself: that would let a host point our server anywhere, and Instagram blocks it anyway.

## What a host sees

| State | When | Row | Inside |
|---|---|---|---|
| Not asked | Not verified, no ask, or the last was withdrawn or already used | Ask Orbit | What's missing, the link, Ask Orbit |
| Asked | An ask is open | Asked | The link, when it was sent, Withdraw |
| Verified | `verified_at` is set, however it got there | Verified | Since when, and that a new name removes it |
| Declined | The last ask was declined | Declined | Orbit's reason, the link again, Ask again |

The state is worked out from `verified_at` and the last ask. Nothing new is stored on the host.

## Renames and other changes

- **Verified, then renamed:** the tick goes at once, as today. The host may ask again; nothing is sent by itself.
- **Renamed with an ask open:** the ask stays, and HQ shows the current name with "Asked as …" beside it. If the rename
  lands while staff have it open, Verify is refused (409 `changed`) until they reload.
- **Tick taken off by staff:** the reason goes out as today, and the host may ask again.
- **Page made private, logo removed, paused or suspended with an ask open:** the ask stays and HQ shows it. Staff decide.
- **The Admin who asked leaves the team:** the ask stays, as it is the host's.
- **That Admin deletes their account:** an ask that wasn't approved goes with it, as host requests do. An approved one
  stays without its link. Another Admin can ask again.

## Messages

- To HQ: new `staffVerifyAsked`, "A host asked to be verified.", with nothing the host typed. It goes to holders of
  Requests, except anyone on that host's team.
- To the host's Admins: `hostVerified` as now, and new `hostVerifyDeclined` with the reason. Both open the Host tab. A
  venue's go to Play Partner's inbox, as its other host messages do.
- Asking and withdrawing send the host nothing.

## Who answers in HQ

The **Host partnerships** role. It holds both pages this needs: Requests to see and decline, Hosts to verify. Someone with
Requests alone sees no Verify button, and the API refuses them. Nobody answers for a host they are on (the platform
owner aside, as today). By the 16 Dec note
every segment role has no holders, so today the platform owner answers.

## Which apps

- **Event Partner:** a Verification row on the Host tab, and its sheet.
- **Console:** the same in Status on Host page. This covers venues too, because every kind of host uses that page.
- **HQ web and the HQ app:** Requests gets "New hosts" and "Verify", and a page for a verify ask.
- **Play Partner:** shares none of these screens. Its Venue tab (`(station)/venue.tsx`) is its own, and the shared
  `host.tsx` only edits the page. See decision 6.

## Migration

Yes, one; its number is taken at merge.

- `event_requests.kind` text, not null, default `host`; `event_requests.link` text, null.
- "One open per person" now counts only `kind = 'host'`. New: one open verify ask per `host_id`.
- `host` stays not null: a verify ask stores the host's name, kind, city and about as they were, which gives "Asked as".

The table is small and old rows take the default, so nothing is rewritten by hand.

## Build, after approval

1. **API and contract:** the migration, `POST` and `DELETE /hosts/:id/verification`, the Admins' `verification` on
   `GET /hosts/:id`, `?kind=verify` on the HQ list, decline, verify closing the ask, both messages, the filters and tests.
2. **HQ web and HQ app:** the switch, the list, the page, the counts.
3. **Console and Event Partner:** the row, the sheet and Status.

Merge 1, 2, 3 in that order, so no ask can arrive before HQ can show it. One deploy then ships the API, HQ web and the
Console together. Build the HQ app next, and Event Partner after it.

Older builds:

- **Event Partner:** ignores the new field and shows no row. The declined message still arrives in its inbox.
- **HQ app:** its list and count leave verify asks out, because the API sends them only when asked for. Its
  `staffVerifyAsked` push opens Requests, which won't show the ask; HQ web will.
- **Tests** use `orbit_event23_test`.

HQ30 (Money) and HQ31 (Analytics, Website) don't touch Requests or Hosts. The Dashboard's waiting count is the one place
to check again before slice 2.

## Owner decisions

1. **What the tick means.** Default: Orbit checked that this host is who its name says. It doesn't rate the host's events.
2. **What the host sends.** Default: one link, with the host's Orbit link on that page. No ID or documents. Alternatives:
   also accept a business document such as GST (stronger, but Orbit then stores documents and the privacy policy has to
   say so); or a link alone (easier, but proves nothing).
3. **What must be in place.** Default: live, public page, logo and about. Alternative: also one published event, which
   shuts out new hosts and venues.
4. **Who may ask.** Default: any Admin. Alternative: only the owner of the host.
5. **After a decline.** Default: ask again at once, up to 3 asks in 30 days. Alternative: wait 7 days.
6. **Play Partner.** Default: venues ask from the Console now, and a row in Play Partner's Venue tab comes later with its
   own take. Alternative: add it to this task.
7. **A rename with an ask open.** Default: the ask stays and HQ sees the new name. Alternative: the ask is withdrawn.
