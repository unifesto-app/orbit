# EVENT25: performers see and leave the shows they're on

Covers H4, H4.2 and H4.4. Status: this plan, Take 30 (Event Partner canvas) and all ten defaults were approved by the owner, 30 Dec 2026.


"Performer" here is any host on another host's event (an `event_acts` row): a Performer, a comedy group, any kind.

## Today

- A host's Admins and Event lead set the acts with `PUT /events/:id/acts` (`api/src/events/routes.ts`), up to 10. The
  whole list is sent with the list the page showed; a list changed since is refused (409 `stale`).
- **The board note is partly out of date: hosts already have a start lock.** That route answers 409 `started` from
  `starts_at` on, checked under the event's row lock. `setActs` itself has none, because HQ shares it and may change
  acts at any time.
- **The lock has a gap.** An Admin can move a running event's start later (`editRule` allows it). The acts then unlock,
  and one can be dropped to keep Loved it from it.
- An act is on the page at once. Nobody asks it, and nobody tells it. It has no list and no way off. The only message
  is `seriesDatesAdded`, when dates are added to a series.
- The accepted flows (Hosts; Performer profiles) say otherwise: the act accepts before its name shows. See decision 1.
- `linkAsked`, `linkAnswered` and `linkRemoved` are in the message catalogue. Nothing sends them.
- Being on an event gives a host its Loved it count, a name on the page and a signal in For you. No money, no access.

## Reuse

| Need | What exists |
|---|---|
| The list in Event Partner | The Events tab's rows (`host/src/app/(launch)/events.tsx`) |
| The show's sheet | `EditSheet`, `Group`, `OpenRow` (`host/src/launch/editSheets.tsx`) |
| The list in the Console | Events' tabs and table (`console/.../events/list.tsx`) |
| "This date" or "this and later" | `restOf` (`api/src/events/series.ts`), which also takes the locks |
| Who may | `teamOf`, role `admin` |
| Telling people | The event's team: a notice job written with the leave (`tellHolders`). The act's Admins: after the commit, as `tellChanged` |
| The host's list after someone leaves | The acts editors, unchanged; the 409 `stale` they already handle |

## Rules

**Who.** Any started Admin of the performer's host sees its shows and can leave them. Its Event leads and Crew see
nothing, as their seats are on that host's own events. Leaving needs the host live or paused, as other changes do.

**What a performer sees.** Title, date and time, place, the event's host, and whether it's cancelled. Never sales,
guests, the online link or anything else private.

| Show | Seen | Can leave |
|---|---|---|
| Draft | No. It appears when it's published | – |
| Published, not started | Yes, soonest first | Yes |
| Link-only, or on a private host | Yes | Yes |
| Moved | Yes, at its new date and place | Yes, until the new start |
| Cancelled | Yes, marked, until its end passes | No, there's nothing to leave |
| Started | Yes | No. "Ask Orbit" opens Help |
| Ended | In Past, newest 50 | No |
| Put back to draft by HQ | No, until it's published again | – |

A show whose page can't be opened (its host is paused or suspended) still lists and can be left; it has no page link.

**What leaving does.**

- The name comes off the event page on its next load, and that show no longer counts towards the performer's Loved it.
- The event's Admins and Event lead are told. The performer's other Admins are told too.
- Ticket holders and followers hear nothing, and no refund window opens (decisions 7 and 8).
- The event, its tickets and its other acts don't change.
- A fest's "Inside the fest" item naming the performer stays. HQ writes those, so HQ removes them.

**Adding them again.** The event's host can't, on that event: 409 `actLeft`, "Tara Menon left this event, so you can't
add them again." HQ can, which clears the record. Being taken off by the host is different: the host can add them back.

## When links lock

At `starts_at`, by the API's clock, read after the event's row is locked: `starts_at <= now` is locked. Not when doors
open, and not at the end.

- **No end time:** no effect, because the lock never reads the end. A published event always has one anyway.
- **No start time:** only drafts, which a performer doesn't see.
- **Date moved before the start:** the lock moves with it.
- **Date moved after the start:** closes the gap above. Once a published event has started and anyone has been let in,
  its start can't be moved later (409 `startedIn`, "People are already in, so the start can't move."). With nobody in,
  it can be postponed as today, and the acts open again. The check goes in `editOne`, so "edit the rest" has it too.
  Known limit: it looks at who is in now, so undoing every check-in first gets past it, and a scan in flight isn't seen.
- **Series:** each date locks at its own start. Leaving "this and later" covers the dates that haven't started, aren't
  cancelled and still have the performer on them.
- **Dates added later** copy the last date's acts, as now, and also its leave records. So someone who left the last
  date isn't on new ones, and the host can't add them there. Someone who left only a middle date is on new ones.
- **Copy event** makes a new event. The leave records don't come along.

## Races

Leaving takes the same locks in the same order as the host's own changes: the event's host (shared), the series row,
then the event or events. The Admin's seat and the clock are read after that.

| At the same moment | Result |
|---|---|
| Performer leaves, host saves the acts | One waits. If the leave is first, the host gets `stale` and reloads. If the save is first and removed them, leaving answers 204, as they are already off. If that save was done before the leave began, it's 404, as nothing says they were ever on; the apps treat it as already off |
| Performer leaves, host cancels | If the cancel is first, 409 `cancelled` |
| Performer leaves, the event starts | The clock is read under the lock, so whoever gets the lock after the start gets 409 `started` |
| Performer leaves, host moves the date | One waits; the lock is judged on the date that's then stored |
| Leaving "this and later", host adds dates | The series row makes one wait. Both orders end with them off |
| Two Admins leave, or a double tap | The second answers 204 and sends no second message |
| The Admin is removed while leaving | The seat is read again under the lock: 404 |

## API

- `GET /hosts/:id/shows` → `{ upcoming, past }`. Each: event id, slug or null, title, start, end, time zone, venue, area,
  city, online, host name and slug, status, `canLeave`, `later` (how many later dates they could also leave).
- `DELETE /hosts/:id/shows/:eventId`, with `?rest=1` for this and later. 204.
- `setActs` refuses a new act with a leave record unless HQ is asking.
- `PUT /events/:id/acts` takes at most 100 new acts an hour from one host on published events, over all of them, taken off
  again or not, and the same act on the same event at most 3 times an India day: 429 `tooMany`. Taking one off is never
  refused, unless the same save also puts one on past a limit. HQ isn't counted, nor are acts put on a draft.
- An edit that moves a published event with acts on it is taken at most 20 times an hour (429 `tooMany`), in
  `PATCH /events/:id` and `/rest`. A series' dates share the count, and an edit of the rest counts once.

**Messages**, replacing the three unused kinds:

- `showUpdate`, to the performer's Admins: put on a show, taken off by the host or Orbit, moved, cancelled, or left by
  another Admin. Put on: at publish, or when added to a published event. A series sends one message, not twelve.
- `actLeft`, to the event's Admins and Event lead: "Tara Menon left Open Mic Night." It opens the event.

Push, inbox and email, at the normal level, once per change. Every real change is told; the limits above
refuse the change instead. Whoever left isn't sent `actLeft`, even when they're on the event's team too. An act taken off while HQ has
the event back in draft is told so by the title it was told before, never the draft's own title or date.

`actLeft` is written with the leave, so a restart doesn't lose it. `showUpdate` goes out after the change commits: a failed
send never undoes the change, but a restart in the middle can lose some.

## HQ

HQ keeps full control: add, remove and reorder acts before or after the start and on cancelled events, as today. Staff
on either host are refused, as today. New: adding someone who left clears their leave record (the audit row names them), and
removing someone tells them. No HQ screen changes.

## Migration

One, additive; its number is taken at merge. `event_act_leaves`: event, host (together the key), who left, when.
Deleting the event or host deletes it; deleting the person's account clears only who.

A separate table, not a "left" column on `event_acts`: the event page, Loved it, For you and series copying all read
that table, and each would need a filter. Nothing is back-filled.

If the owner picks "can be added again" in decision 4, there is no migration.

## Build

1. **API and contract:** the table, both routes, the re-add refusal, the `startedIn` guard, both messages, series copy, tests
   (each row of the race table, and the edges of the lock).
2. **Event Partner:** the section on Events, the sheet, and where `showUpdate` opens.
3. **Console:** the tab on Events. In parallel with 2, as they share no files.

Merge 1 first. One deploy then ships the API and the Console, then an Event Partner build. The Orbit app, web and HQ need
nothing. Tests use `orbit_event25_test`.

**Old Event Partner builds:** they show no list. A `showUpdate` push is titled with the sender's name (the event's host, or
Orbit), its inbox row is labelled "Show update", and both open the Inbox. Adding someone who
left, and moving a running event's start, both show the API's own words, which these builds already display.

## Not in this task

- The performer's public page lists only its own events. The flow says it should list shows it's on too.
- Followers of a performer hearing about its shows.
- Play Partner. A venue that is on someone's event sees it in the Console (decision 9).

## Owner decisions (all approved at their defaults)

1. **Must a performer accept first?** Default: no, as built. They're on at once, are told, and can leave. Alternative:
   accept first, as the flow docs say. That stops a host using a name without asking, but nothing shows until someone
   answers, and it needs an ask, a decline, a lapse and changes to both acts editors.
2. **Who can leave a show?** Default: any Admin of the performer, and its other Admins are told. Alternative: only the owner.
3. **Does a performer see drafts?** Default: no, only once published, so a host's unannounced plans stay private.
   Alternative: yes, marked "Not published".
4. **Can the host add them again after they leave?** Default: no, not on that event; Orbit can. Alternative: yes, and
   they can leave again (no migration, but a host could keep putting them back).
5. **A repeating event.** Default: choose "This date" or "This and later dates". Alternative: one date at a time.
6. **The start lock's gap.** Default: once an event has started and someone is in, its start can't be moved later.
   Alternative: leave it as it is.
7. **Ticket holders when a performer leaves after sales.** Default: not told, no refund window, as when a host removes an act
   today. Alternative: tell them and open the change-refund window, as the flow doc says. The host pays for those
   refunds, so a performer leaving would cost the host money.
8. **Followers.** Default: nobody is told. Alternative: tell the performer's followers.
9. **Which apps.** Default: Event Partner and the Console. Alternative: Play Partner too, for venues.
10. **What performers are told about.** Default: put on, taken off, moved, cancelled. Alternative: only put on and taken off.
