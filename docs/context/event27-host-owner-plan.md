# EVENT27: change a host's owner

Covers T3.2. Status: approved 30 Dec 2026, with every default below and Take 31 (Event Partner canvas).

## Today

- `hosts.owner_id` is set when a host starts and nothing ever changes it. No route, no HQ button.
- The owner is a mark on one Admin. Only the owner can pause, archive or restore the host and sign Orbit's host agreement.
  The owner can't leave or be removed ("Ask Orbit to change the owner first"), and can't delete their account while they
  own a host that isn't archived.
- **Any Admin can already replace the bank account, ask for payouts and remove other Admins.** So a takeover's real gain is
  this: the thief can't be removed, and the real owner can.
- A notice kind `ownerChange` is in the contract. Nothing sends it.

## Already decided (Hosts decision 8, Nov 2026)

If the owner asks, it happens at once. Otherwise another Admin asks, it waits 7 days, the owner and every Admin can stop it,
and bank changes and payouts hold until it's settled. This plan keeps that and tightens one thing: **nothing lands by itself
after 7 days. HQ has to approve it** (decision 3).

## Two ways

| | Hand over | Ask Orbit |
|---|---|---|
| For | The owner is here | The owner is gone |
| Who starts it | The owner | Another Admin, for themselves only |
| Who it can go to | Any other Admin of the host | The Admin asking, on the team 30 days or more |
| They confirm | A code, on this device, in the last 10 minutes | The same |
| The other side | The new owner accepts, with their own code, within 14 days | The owner and every other Admin are told at once, and any of them can stop it |
| HQ | Not needed; it's in the audit log | Approves after 7 days, or declines at any time |
| Lands | When the new owner accepts | When HQ approves |

"A code" is the check that account deletion uses today (`POST /me/fresh`), with its 7-day hold for a number that has just
moved to a new phone. Here the hold covers an account with only a phone number too.

Neither way works for an archived or suspended host, a review (demo) account, or a new owner who is suspended or set to be
deleted. One open request per host, of either kind. It closes if the owner archives the host, or if either person asks to
delete their account.

## When the owner is gone

| Case | What happens |
|---|---|
| Doesn't answer | An Admin asks. After 7 days HQ looks and decides. |
| Lost their account | The same. If they can't sign in to stop it, they write to support and HQ declines. |
| Suspended by Orbit | The same. HQ sees the suspension. |
| Has asked to delete their account | Can't happen while they own a live or paused host. Handing over is what frees them. |
| Deleted their account | Only possible once the host is archived. It stays archived. |
| No other Admin | Nobody can ask. HQ never gives a host to someone who isn't one of its Admins. They write to support, and HQ can suspend the host. |

**What the asker sends:** one of three choices: they left, I can't reach them, they lost their account. No free text, no ID, no
document, no phone number. Anything more is said in a support thread.

**What HQ sees, all of it already held:** the reason; when the owner last used Orbit; whether our message reached them; how long
the asker has been an Admin and who added them; when the bank account last changed; payouts waiting; the other Admins; Admins who
went in the 30 days before the ask or since, and who removed them; and earlier requests. Staff the request is about, or on the
host's team, don't see any of it.

## Who answers in HQ

**Host partnerships**, as for verify requests: it holds Requests and Hosts, and both are needed to approve. Nobody holds that
role today, so the platform owner answers.

Refused: anyone on the host's team, invited to it or gone from it in the last 30 days (`onHost`); and anyone who is the
asker or the owner, second accounts on the same device included (`isOwn`). The platform owner is exempt from these checks
everywhere else. Here they are still refused when they would get the host themselves, by an ask or an undo.

## What changes, and what doesn't

| | On landing |
|---|---|
| Old owner | Stays an Admin. Can't be removed for 7 days, but may leave. |
| New owner | Same seat, now the owner. |
| Bank account | Stays as it is. **Can't be added or changed for 7 days**, whichever way it went. One saved before the change can't be verified in that time either; HQ can still reject it. |
| Payouts already asked for | Hand over: carry on, to the same checked account. Ask Orbit: can't be marked paid until HQ answers, then carry on. |
| New payout asks | Wait until the new owner signs the host agreement. The API already does this, as only the owner's signature counts; it checks again under the host's lock. |
| Host agreement | The old owner's signed copy stays, as a legal record. One sent to them and not signed is voided. |
| Verified tick | Stays: the name and page haven't changed. |
| Open verify request, refund requests, team invites | Stay. They're the host's. |
| Fee plan, events, links, own domain, followers | Unchanged. |

A host can't be handed over again for 7 days after a change of owner. Otherwise a thief could pass it to an accomplice, and the
first owner would lose both their protected seat and Undo.

While an Ask Orbit request is open, the bank account can't be changed or verified, payouts can't be asked for, and none can be marked paid.
That lets one Admin freeze the money, so: 30 days on the team first, anyone else on the team can stop it in one tap, and once it's
stopped or declined the same person can't ask again for 30 days.

## Undoing a wrong change

- **Undo** on the request's page in HQ, with a reason. It gives the host back to the previous owner at once, and puts their Admin
  seat back if they left. Any change that landed can be undone: every later one is undone with it, so a host passed on
  twice comes back in one go. Only the person getting it back must be able to own a host; it doesn't matter if anyone in between is
  suspended or gone. An open request on the host closes, with no 30-day wait for its sender. The same people answer, with the same refusals, for everyone the undone changes name.
- The previous owner is told how in the message about the change: "Not you? Tell Orbit." opens support.
- After an undo, the seat protection is off: whoever wrongly became owner can be removed at once. The bank stays locked for 7
  days from the undo for every Admin but the owner, who may need to put their own account back. An account saved or
  verified since the change that's undone has to be checked by staff again before Orbit pays to it.
- For the first 7 days the bank account can't have changed and the previous owner can't have been removed, so nothing is lost
  if they speak up in that time. After that, Undo still works but money already paid out doesn't come back.

## Messages

All are "must" (push, inbox, email) and open the Host tab. Email matters most here: older app builds have no screen for this.

| To | When |
|---|---|
| New owner | They're offered the host |
| Owner and every other Admin | An Admin asked Orbit. Who, and that they can stop it. |
| Old owner, new owner, every other Admin | The owner changed, or was changed back (`ownerChange`). After an undo the first two also read HQ's reason. |
| Whoever started it | It was turned down, stopped or declined, with HQ's reason if HQ declined; or it closed with an undo or the host archived |
| Requests holders in HQ, less anyone on the team | A new request (`staffOwnerAsked`, no names) |
| Requests and Hosts holders | HQ approved, declined or undid one (`staffRiskyAction`) |

**Audit log:** `hosts.ownerOffer`, `hosts.ownerAsk`, `hosts.ownerStop`, `hosts.ownerDecline` and `hosts.owner`, the last with from, to
and how (handed over, by Orbit, undone). Each is written in the same transaction as the change.

## Races

Every step locks the people in id order, then the host, then the request, as verify requests do, and reads all of it again.

- **Team edits. This needs a fix in code that exists.** Remove and Leave read who the owner is before their transaction and take
  no host lock. If the owner changed in between, the new owner could be removed or leave, and the host would have an owner who
  isn't on its team. Both must lock the host and look again.
- **New owner removed, or leaves, first:** their request closes in the same step, and accepting or approving refuses without
  an Admin seat.
- **Account deletion:** landing checks the new owner under their lock. If their deletion request lands just after, the day-30
  check already finds they own a host and cancels it. The day-30 run also has to delete that
  person's unlanded `owner` requests, as it does verify asks.
- **Payouts and bank:** replacing the bank account takes no host lock today. It must take one, then check the hold. Asking for a
  payout already locks the host, so it gains one check. Marking one paid checks for an open request in the same transaction.
- **Stop against Approve:** whoever locks the request first wins; the other hears that it's no longer waiting.
- **Two requests at once:** a partial unique index decides.

## Migration

One; its number is taken at merge.

- `event_requests.kind` also allows `owner`. New columns: `to_user_id` (the new owner), `from_user_id` (the owner at the time, for
  Undo), `why`, and `undone_at`. A hand over is a row the owner sent; an Ask Orbit is one where the sender is also the new owner.
- `hosts.owner_since`, null until the first change. The 7-day locks count from it.
- One open `owner` row per host.

HQ's Open list shows only the requests that are for Orbit to answer. Its Approved list also shows hand overs that landed, so
that Undo reaches them.

## Older API and app builds

- **An older API is the danger.** `decide()` in `requests.ts` treats any kind that isn't `verify` as a request to host, so
  Approve would make a second host. Slice 1 turns that round: only `host` can be approved there, and any other kind answers
  "nothing here". Once one `owner` row exists, **don't roll the API back past slice 1**. If we must, withdraw the open `owner` rows
  first.
- **Older HQ app:** never asks for `kind=owner`, so its list and count don't change. The push opens Requests, which won't
  show it; HQ web does.
- **Older Event Partner:** no row and no Accept. The email links to the Console, which has both.
- **Play Partner:** no screens in this task. Venues use the Console, as for verify.

## Order

1. **API and contract:** migration, routes, holds, the two lock fixes, messages, tests on `orbit_event27_test`. Reviewed by Fable.
2. **HQ web and HQ app:** the third list, the page, Undo.
3. **Console and Event Partner:** the row, the sheets, Accept.

Merge in that order, so nobody can ask before HQ can see it. One deploy ships the API, HQ web and Console together; EVENT23 goes in
it too if it hasn't gone out by then. Then the HQ app build, then Event Partner.

## Owner decisions (all approved at their defaults)

Recommended default first.

1. **Who has to agree to a hand over.** Default: the owner and the new owner, each with a code, and no HQ step (as decided in Nov).
   Alternative: HQ approves every one, which is safer against a stolen phone but makes every honest host wait.
2. **Who may ask when the owner is gone.** Default: an Admin of 30 days or more, for themselves. Alternative: any Admin, at once.
3. **After 7 days.** Default: HQ must approve; nothing lands by itself. Alternative: it lands by itself unless stopped, as
   written in Nov. That gives a host away if the owner is only travelling.
4. **Who can stop it.** Default: the owner or any other Admin. Alternative: only the owner, so a quarrelling Admin can't block it;
   HQ then decides alone.
5. **Proof.** Default: one of three reasons and what Orbit already holds, with no documents. Alternative: ask for a letter or ID when
   the owner has died or left. Orbit would then store identity documents, and the privacy policy would have to say so.
6. **Which HQ role.** Default: Host partnerships, as for verify. Alternative: the platform owner only.
7. **The bank account.** Default: locked for 7 days after any change of owner, payouts carrying on to the account already checked.
   Alternative: no lock after a hand over, so a new owner can add their own account the same day, and so can a thief.
8. **The old owner.** Default: stays an Admin, and can't be removed for 7 days. Alternative: leaves the team at once.
9. **The tick.** Default: stays. Alternative: it goes and the new owner asks again, which guards against a verified host being sold.
10. **No other Admin.** Default: HQ can't hand the host to an outsider. Alternative: HQ may, with proof (see 5).
