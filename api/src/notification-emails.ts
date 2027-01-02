import { createHmac, timingSafeEqual } from "node:crypto";
import { type Channel, EMAIL_SWITCHES, type EmailSwitch, fillVars, formatPrice, inboxApp, isMust, KINDS, type NoticeKind, ONBOARDING_LINK, CONTACT, type Wording } from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { notificationTemplates } from "./db/schema.ts";
import type { Tx } from "./http.ts";
import { type Banner, esc, frame } from "./email-frame.ts";

// What each notification says, by email and in the inbox (notifications build plan, PR 1): the kinds the code calls
// today, plus welcome. One line serves as the email's lead and the inbox row; where there is none, the subject is the
// whole message. A kind with no wording yet still sends, with a plain fallback. Plain sentences, no exclamation marks,
// dates as "26 Nov" in India time, never an id. No links to screens yet. Optional emails (optionalSwitch) carry an
// unsubscribe link (PR 6); Must and the one-off welcome don't. Replies go to the contact address.
// Galaxy can reword a kind per channel (PR 8, notification_templates): its wording, with {name} placeholders from VARS,
// replaces the subject and line here; the rest of the email (the "why", the unsubscribe link) and the inbox's sender stay.

const SITE = "https://heyorbit.in";
const CONSOLE = "https://console.heyorbit.in";
type Data = Record<string, unknown>;
type Words = { subject: string; line?: string };

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
// The host app a request was asked from, as inboxApp sends it there.
const partnerApp = (d: Data) => (inboxApp("eventRequestAnswered", d) === "station" ? "Orbit Play Partner" : "Orbit Event Partner");
const day = (v: unknown) => {
  const d = new Date(str(v));
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
};
// A slot's start: its day and time.
const dayTime = (v: unknown) => {
  const d = new Date(str(v));
  if (isNaN(d.getTime())) return "";
  return `${day(v)}, ${time(v)}`;
};
const time = (v: unknown) => {
  const d = new Date(str(v));
  return isNaN(d.getTime()) ? "" : d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
};
const dayOf = (v: unknown) => {
  const d = new Date(str(v));
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
};
// "3 later dates", and " and 3 later dates" or nothing (a series' `later`).
const laterDates = (d: Data) => `${Number(d.later)} later ${Number(d.later) === 1 ? "date" : "dates"}`;
const andLater = (d: Data) => (Number(d.later) ? ` and ${laterDates(d)}` : "");
const METHOD: Record<string, string> = { email: "email", phone: "phone number", passkey: "passkey", google: "Google", apple: "Apple" };
const THE_METHOD: Record<string, string> = { email: "your email", phone: "your phone number", passkey: "a passkey", google: "Google", apple: "Apple" };
const AUDIT = "See the audit log in Orbit HQ.";

const UNCONFIRMED: Record<string, string> = {
  fewLeft: "It sold out",
  closed: "Booking closed",
  cancelled: "The event was cancelled",
  ended: "The event ended",
  notOpen: "Booking wasn’t open",
  tooYoung: "The event is for older guests now",
  teamSize: "The team size changed",
  runsIt: "You joined the hackathon’s own team",
  onTeam: "You joined another team",
  full: "That slot filled up",
  notHeld: "That hold ran out",
  doorLate: "The door’s QR ran out",
};

// Why an Admin asks Orbit to be the owner (OWNER_WHYS), after "because".
const OWNER_WHY: Record<string, string> = { left: "the owner has left", unreachable: "they can’t reach the owner", lostAccount: "the owner lost their account" };
const ownerWhy = (v: unknown) => OWNER_WHY[str(v)] ?? str(v);
const NOT_YOU = `Not you? Tell Orbit in Help and support, or write to ${CONTACT}.`;
// EVENT27: the owner changed, or was changed back (`how` undo), as each reads it: `you` is the new owner, the old one, or
// another Admin.
const ownerChanged = (d: Data): Words => {
  const [host, name] = [str(d.hostName), str(d.name) || "Another Admin"];
  const undo = d.how === "undo";
  const why = d.reason ? ` ${because(d)}` : "";
  if (d.you === "new")
    return { subject: `You’re the owner of ${host}${undo ? " again" : ""}`, line: `${undo ? "Only you can add or change its bank account" : "Its bank account can’t be added or changed"} until ${day(d.until)}. To ask for payouts, sign Orbit’s host agreement${undo ? " if you haven’t" : ""}.${why}` };
  const line = undo ? `Orbit gave it back to ${name}, who owned it before.` : `${name} is the owner now.`;
  return { subject: `${host} has ${undo ? "its last owner back" : "a new owner"}`, line: d.you === "old" ? `${line}${why}${undo ? "" : " You’re still an Admin."} ${NOT_YOU}` : line };
};

const WORDS: Partial<Record<NoticeKind, (d: Data) => Words>> = {
  welcome: () => ({ subject: "Welcome to Orbit", line: "You’re in. There’s more to life beyond the usual." }),
  signInMethodChanged: (d) => ({
    subject: "Your Orbit sign-in changed",
    line: `A way to sign in was ${str(d.change)}: ${METHOD[str(d.method)] ?? str(d.method)}. If this wasn’t you, open Sign-in and security and remove it.`,
  }),
  // `host`: a host's owner, which waits the same (hosts/owner.ts).
  signInMethodChangeHeld: (d) =>
    d.method === "host"
      ? {
          subject: "A change to a host’s owner is on hold",
          line: `Someone tried to change a host’s owner from your account. It’s on hold until ${day(d.until)}. If this wasn’t you, nothing has changed.`,
        }
      : {
          subject: "A change to your Orbit sign-in is on hold",
          line: `Someone tried to ${str(d.change)} ${
            d.method === "account" ? "your account" : `${THE_METHOD[str(d.method)] ?? str(d.method)} on your account`
          }. It’s on hold until ${day(d.until)}. If this wasn’t you, nothing has changed.`,
        },
  phoneMovedAway: (d) => ({
    subject: "Your number moved to another Orbit account",
    line: `The number ending in ${str(d.phone).slice(-4)} now signs in to a different account. Your account is still here; sign in with your email.`,
  }),
  deletionScheduled: (d) => ({ subject: `Your Orbit account will be deleted on ${day(d.dueAt)}`, line: "Sign in before then to keep it." }),
  deletionCancelled: () => ({ subject: "Your Orbit account is staying", line: "The deletion was cancelled." }),
  deletionBlocked: () => ({ subject: "We couldn’t delete your Orbit account yet", line: "Some things need sorting out first. Open Delete account to see them." }),
  accountDeleted: () => ({ subject: "Your Orbit account is deleted", line: "Your details are gone. Thank you for being here." }),
  accountSuspended: (d) => ({
    subject: "Your Orbit account is suspended",
    line: `Reason: ${str(d.reason)}. ${d.until ? `Until ${day(d.until)}.` : "No end date."} Reply to this email to ask about it.`,
  }),
  accountLifted: () => ({ subject: "Your Orbit account is open again", line: "You can sign in as before." }),
  supportReply: () => ({ subject: "Orbit replied to your message", line: "Open Help and support in the app to read it." }),
  // A fixed subject: the host name is typed by whoever invites, so it stays in the body.
  teamInvite: (d) => ({
    subject: "You’re invited to a team on Orbit",
    line: `${str(d.hostName)} invited you to their team${d.eventTitle ? ` for ${str(d.eventTitle)}, as ${roleName(d.role)}` : ""}. Sign in to Orbit with this number or email to answer. The invite lasts 14 days.`,
  }),
  teamInviteWithdrawn: (d) => ({ subject: `An invite at ${str(d.hostName)} was withdrawn`, line: `The invite to ${str(d.contact)} is no longer open.` }),
  staffInvite: () => ({
    subject: "You’re invited to Orbit’s staff",
    line: `Sign in to Orbit HQ at ${ONBOARDING_LINK} with this email to answer. New to Orbit? You’ll add your mobile number and a few details there first. Your access starts once you’ve signed your papers. The invite lasts 14 days.`,
  }),
  // Desk and an event's Crew start on accept (roles/routes.ts); an Admin or Event lead waits for the adder's confirm.
  teamAccepted: (d) => ({
    subject: `${str(d.name) || "Someone"} accepted your invite`,
    line:
      d.role === "desk"
        ? `${str(d.name) || "Someone"} is on the counter now, as Desk.`
        : d.role === "crew"
          ? `${str(d.name) || "Someone"} is on the door now, as Crew.`
          : `Confirm them as ${roleName(d.role)} to start their role.`,
  }),
  teamRoleStarted: (d) => ({
    subject: `Your role at ${str(d.hostName)} has started`,
    line: d.eventTitle ? `You’re on ${str(d.eventTitle)} as ${roleName(d.role)}.` : `You’re on the team as ${roleName(d.role)}.`,
  }),
  teamRemoved: (d) => ({
    subject: `You were removed from ${str(d.hostName)}`,
    line: d.eventTitle ? `You’re no longer on the team for ${str(d.eventTitle)}.` : "You no longer have access to this team.",
  }),
  teamLeft: (d) => ({ subject: `${str(d.name) || "Someone"} left ${str(d.hostName)}` }),
  hostStatus: (d) => ({ subject: `${str(d.hostName)} is now ${str(d.status)}` }),
  hostVerified: (d) => ({ subject: `${str(d.hostName)} is verified` }),
  hostUnverified: (d) => ({ subject: `${str(d.hostName)} is no longer verified`, line: `Reason: ${str(d.reason)}.` }),
  hostVerifyDeclined: (d) => ({ subject: `${str(d.hostName)} wasn’t verified`, line: `Orbit declined your ask to be verified. ${because(d)}` }),
  hostOwnerOffered: (d) => ({
    subject: `${str(d.name) || "The owner"} wants to hand you ${str(d.hostName)}`,
    line: `You’d be its owner. Accept by ${day(d.until)} in Orbit Event Partner or the Orbit Console, or say no.`,
  }),
  hostOwnerAsked: (d) => ({
    subject: `${str(d.name) || "An Admin"} asked to be the owner of ${str(d.hostName)}`,
    line: `They asked Orbit because ${ownerWhy(d.why)}. Not right? Any Admin can stop it, in Orbit Event Partner or the Orbit Console. Orbit decides from ${day(d.from)}. The bank account can’t change and payouts wait until that’s settled.`,
  }),
  hostOwnerClosed: (d) => {
    const host = str(d.hostName);
    if (d.how === "undone") return { subject: `Your ${d.ask ? "ask to own" : "offer of"} ${host} is closed`, line: "Orbit changed the host’s owner back, so this closed." };
    if (d.how === "archived") return { subject: `Your ask to own ${host} is closed`, line: "The owner archived the host, so this closed." };
    if (!d.ask) return { subject: `${str(d.name) || "They"} won’t be taking over ${host}`, line: "The offer is closed. You’re still the owner." };
    const declined = d.how === "declined";
    return {
      subject: `Your ask to own ${host} was ${declined ? "declined" : "stopped"}`,
      line: `${declined ? `Orbit declined it. ${because(d)}` : "The owner or another Admin stopped it."} You can ask again from ${day(d.until)}.`,
    };
  },
  ownerChange: ownerChanged,
  hostSuspended: (d) => ({ subject: `${str(d.hostName)} is suspended`, line: `Reason: ${str(d.reason)}.` }),
  hostLifted: (d) => ({ subject: `${str(d.hostName)} is open again` }),
  hostParentSet: (d) => ({
    subject: d.parentName ? `${str(d.hostName)} is now part of ${str(d.parentName)}` : `${str(d.hostName)} is no longer part of another host`,
  }),
  eventRequestAnswered: (d) =>
    d.decision === "approved"
      ? { subject: "Your request to host is approved", line: `${str(d.name)} is on Orbit, unverified for now. Open ${partnerApp(d)} to carry on.` }
      : d.decision === "changes"
        ? { subject: "Your request to host needs a change", line: `What to change: ${str(d.reason)}. Edit your request in ${partnerApp(d)} and send it again.` }
        : { subject: "Your request to host was declined", line: `Reason: ${str(d.reason)}.` },
  // The subject is the whole message (NB26); its email adds the one button (emailFor).
  waitlistSeatsFree: (d) => ({ subject: `Tickets for ${str(d.title)} are free again. First to pay gets them.` }),
  // Claim links (claims.ts). `name` is the friend's, as they signed up.
  seatClaimed: (d) => ({ subject: `${str(d.name) || "A friend"} took a seat on your booking`, line: `${str(d.name) || "A friend"} has their own ticket for ${str(d.title)} now. Yours admits one fewer.` }),
  seatUnclaimed: (d) => ({ subject: `${str(d.name) || "A friend"} gave their seat back`, line: `${str(d.name) || "A friend"} gave back their seat for ${str(d.title)}. It’s on your ticket again.` }),
  seatTakenBack: (d) => ({
    subject: `Your ticket for ${str(d.title)} is cancelled`,
    line: d.team ? `Your team ${str(d.team)} isn’t booked for ${str(d.title)} any more, so your ticket is cancelled.` : d.refunded ? `The booking your seat for ${str(d.title)} came from was refunded, so your ticket is cancelled.` : `The friend who shared their booking for ${str(d.title)} took your seat back, so your ticket is cancelled.`,
  }),
  ticketPassed: (d) => ({ subject: `${str(d.name) || "A friend"} has your ticket now`, line: `You passed on your ticket for ${str(d.title)} to ${str(d.name) || "a friend"}. Your QR has stopped working.` }),
  slotFreedAgain: (d) => ({ subject: `A slot at ${str(d.hostName)} is free again`, line: `${str(d.station)}, ${dayTime(d.start)}. Book it before someone else does.` }),
  slotBooked: (d) => ({ subject: `New booking at ${str(d.hostName)}`, line: `${str(d.count)} × ${str(d.station)}, ${dayTime(d.start)}.` }),
  slotCancelled: (d) => ({ subject: `Booking cancelled at ${str(d.hostName)}`, line: `${str(d.count)} × ${str(d.station)}, ${dayTime(d.start)}.` }),
  // An event at an Orbit venue (slots/asks.ts): the venue's Admins are asked, the event host's Admins hear the answer.
  venueAsked: (d) => ({ subject: `${str(d.hostName)} asked ${str(d.venueName)} to hold ${str(d.title)}`, line: `${dayTime(d.start)} to ${time(d.end)}. Answer in Orbit Play Partner.` }),
  venueAccepted: (d) => ({ subject: `${str(d.venueName)} is holding ${str(d.title)}`, line: `${dayTime(d.start)} to ${time(d.end)}. You can publish it now.` }),
  venueDeclined: (d) => ({
    subject: `${str(d.venueName)} can’t hold ${str(d.title)}`,
    line: `${dayTime(d.start)} to ${time(d.end)}.${d.reason ? ` Reason: ${str(d.reason)}.` : ""} Ask for other hours, or pick another place.`,
  }),
  // Paying (payments/routes.ts): `reason` is the check that failed when the money landed.
  soldOutWhilePaying: (d) => ({
    subject: "We refunded your payment",
    line: d.reason === "otherTicket"
      ? "Your first payment for this event came through after you booked another ticket, so we refunded it in full, fee included. Your ticket stands."
      : `${UNCONFIRMED[str(d.reason)] ?? "We couldn’t confirm your ticket"} while you were paying, so we refunded you in full, fee included.`,
  }),
  paidTwice: () => ({ subject: "We refunded your payment", line: "You already have this ticket, so we refunded this payment in full." }),
  // The line stands alone: it is also the inbox row and the push. refundPaise is what this cancel sends back (a remainder after a part refund).
  eventCancelled: (d) => ({
    subject: `${str(d.title)} is cancelled`,
    line: `${str(d.title)} is cancelled. ${because(d)}${Number(d.refundPaise) > 0 ? ` ${formatPrice(Number(d.refundPaise))} comes back to you.` : ""}`,
  }),
  // EVENT17 (events/routes.ts tellChanged): the new day and place; refundUntil only when the change opened a refund.
  eventChanged: (d) => ({
    subject: `${str(d.title)} has changed`,
    line: `Now ${dayTime(d.startsAt)}${d.venue ? ` at ${str(d.venue)}` : ""}.${d.refundUntil ? ` Can’t make it? Get a full refund in the app until ${day(d.refundUntil)}.` : ""}`,
  }),
  // EVENT16 (events/routes.ts POST /series/:id/more): to the Admins of each act host on the new dates.
  seriesDatesAdded: (d) => ({ subject: `${str(d.hostName)} added dates to ${str(d.title)}`, line: "You’re on the new dates too." }),
  // EVENT25 (shows.ts): to an act's Admins, one for a series whatever its dates; `later` counts the ones after `start`. hostName
  // is the event's host, left out when Orbit did it; on `left` it's the act's own, as the message is its team's.
  showUpdate: (d) => {
    const act = str(d.actName), title = str(d.title), by = str(d.hostName) || "Orbit";
    const when = `${dayTime(d.start)}${d.venue ? ` at ${str(d.venue)}` : ""}`;
    switch (d.change) {
      case "removed":
        // No start: the event is back in draft. The title is the one they were told, if it's still known (shows.ts saw).
        if (!title) return { subject: `${act} is off a show`, line: `${by} took ${act} off a show that isn’t published any more.` };
        return { subject: `${act} is off ${title}`, line: `${by} took ${act} off ${title}, ${d.start ? day(d.start) : "which isn’t published any more"}.` };
      case "moved":
        return { subject: `${title} has changed`, line: `${act}’s show ${title} is now ${when}.${Number(d.later) ? ` ${laterDates(d)} changed too.` : ""}` };
      case "cancelled":
        return { subject: `${title} is cancelled`, line: `${act}’s show ${title} is cancelled: ${day(d.start)}${andLater(d)}.` };
      case "left":
        return { subject: `${act} left ${title}`, line: `${str(d.name) || "An Admin"} took ${act} off ${title}, ${day(d.start)}${andLater(d)}.` };
      default:
        return { subject: `${act} is on ${title}`, line: `${by} put ${act} on ${title}, ${when}${Number(d.later) ? `, and ${laterDates(d)}` : ""}.` };
    }
  },
  actLeft: (d) => ({ subject: `${str(d.actName)} left ${str(d.title)}`, line: `${str(d.actName)} left ${str(d.title)}, ${day(d.start)}${andLater(d)}.` }),
  // EVENT26: the inbox alone, so never sent as an email.
  takenOff: (d) => {
    const subject = `Orbit took ${d.what === "winners" ? "the winners" : "a photo"} off ${str(d.title)}`;
    return { subject, line: `${subject}. ${because(d)}` };
  },
  refundSent: (d) => ({
    subject: "Your refund is on its way",
    line: `${formatPrice(Number(d.amountPaise) || 0)} is on its way back to you. It takes 5 to 7 working days to reach your account.`,
  }),
  // Refund asks (payments/refund-requests.ts). The host's carries no buyer's name or words (they reach lock screens);
  // the Event Partner screen shows them. `until`: when the host's answer is due, null when Orbit answers it.
  refundRequested: (d) => ({
    subject: "Someone asked for a refund",
    line: `A refund of ${formatPrice(Number(d.amountPaise) || 0)} was asked for on ${str(d.title)}. ${d.until ? `Answer by ${dayTime(d.until)}, or Orbit will.` : "Orbit answers this one."}`,
  }),
  refundApproved: (d) => ({
    subject: "Your refund is approved",
    line: `Your refund for ${str(d.title)} is approved. ${formatPrice(Number(d.amountPaise) || 0)} comes back to you, and the ticket is cancelled.`,
  }),
  refundDeclined: (d) => ({ subject: "Your refund wasn’t approved", line: `Your refund for ${str(d.title)} wasn’t approved. ${because(d)} Your ticket still stands.` }),
  payoutPaid: (d) => ({ subject: "Your payout is on its way", line: `${formatPrice(Number(d.amountPaise) || 0)} was sent to your bank account. UTR ${str(d.utr)}.` }),
  payoutCancelled: (d) => ({ subject: "A payout was cancelled", line: `${formatPrice(Number(d.amountPaise) || 0)}. Reason: ${str(d.reason)}.` }),
  bankChanged: (d) => ({
    subject: `Where Orbit pays ${str(d.hostName)} changed`,
    line: "Orbit checks the new account before paying to it. If none of your Admins changed it, write to Orbit at once.",
  }),
  bankChecked: (d) =>
    d.state === "verified"
      ? { subject: "Your bank account is verified", line: `Orbit pays ${str(d.hostName)}’s payouts to it.` }
      : { subject: "Orbit couldn’t verify your bank account", line: `Reason: ${str(d.reason)}. Replace it in the app to be paid.` },
  feeChange: (d) => ({
    subject: `${str(d.hostName)}’s fee plan changed`,
    line: `${d.plan === "5+0" ? "5% from the buyer, no commission" : "3% from the buyer and 2% commission"}, ${d.feeIncluded ? "with the fee included in your prices" : "with the fee on top of your prices"}. It applies to sales from now on.`,
  }),
  slotConfirmed: (d) => ({ subject: `You’re booked at ${str(d.hostName)}`, line: `${str(d.station)}, ${dayTime(d.start)}. Show code ${str(d.code)} at the counter.` }),
  slotReleased: (d) => ({ subject: `Your slot at ${str(d.hostName)} was released`, line: `You didn’t check in for ${dayTime(d.start)}, so the slot was freed.` }),
  hostAnnouncement: (d) => ({ subject: `${str(d.hostName) || "The host"} about ${str(d.title)}`, line: str(d.text) }),
  eventTomorrow: (d) => ({ subject: `Coming up: ${str(d.title)}`, line: `${str(d.title)} starts tomorrow at ${time(d.startsAt)}.` }),
  eventStartingSoon: (d) => ({ subject: `${str(d.title)} starts soon`, line: `${str(d.title)} starts in an hour.` }),
  // `letIn`: only someone let in can love it (announcements.ts); anyone else reads the thanks alone.
  thanksForComing: (d) => ({ subject: `Thanks for coming to ${str(d.title)}`, ...(d.letIn === true && { line: `Thanks for coming to ${str(d.title)}. Loved it? Say so on the event page.` }) }),
  // inRoom (rooms.ts): never the other person's name, which the room shows once it's opened.
  inRoomAsk: (d) => ({ subject: "Someone wants to connect", line: `Someone at ${str(d.title)} asked to connect. Open the room to answer.` }),
  inRoomConnected: (d) => ({ subject: "You’re connected", line: `Someone at ${str(d.title)} said yes. Open the room to see how to reach them.` }),
  inRoomRemoved: (d) => ({ subject: `You’re no longer in the room for ${str(d.title)}` }),
  inRoomCardRemoved: (d) => ({ subject: "Your card was removed from a room", line: `Orbit removed your card from the room for ${str(d.title)}. Reason: ${str(d.reason)}.` }),
  inRoomBarred: (d) => ({ subject: "You can’t join rooms on Orbit", line: `Orbit barred you from event rooms. Reason: ${str(d.reason)}. Write to us from Help to ask about it.` }),
  // Broadcasts (broadcasts.ts): the staff's own title and text.
  orbitNews: (d) => ({ subject: str(d.title), line: str(d.text) }),
  orbitNotice: (d) => ({ subject: str(d.title), line: str(d.text) }),
  broadcastWaiting: (d) => ({
    subject: "A broadcast is waiting for a second person",
    line: `“${str(d.title)}” to ${str(d.audienceCount)} people. Confirm or cancel it in HQ, Notifications, Broadcasts.`,
  }),
  followedHostEvent: (d) => ({ subject: `${str(d.hostName) || "A host you follow"} has a new event`, line: str(d.title) }),
  // event-pushes.ts. Near you says what, where and when only: never why, on a lock screen.
  savedEventOpens: (d) => ({ subject: `Booking is open for ${str(d.title)}`, line: `You saved ${str(d.title)}. Booking is open now.` }),
  nearYou: (d) => ({ subject: [str(d.title), str(d.area), dayOf(d.startsAt)].filter(Boolean).join(", ") }),
  // ponytail: `?? d.features` / `?? d.feature` read notices queued before grants moved to roles; drop them a week after
  // that deploy, once none can still be waiting to send.
  staffGrantAdded: (d) => ({
    subject: "Staff access was given",
    line: `Roles: ${list(d.roles ?? d.features)}. Reason: ${str(d.reason)}. ${AUDIT}`,
  }),
  staffGrantStarted: (d) => ({ subject: "Staff access started", line: `Role: ${str(d.role ?? d.feature)}. Reason: ${str(d.reason)}.` }),
  staffGrantEnded: (d) => ({ subject: "Staff access ended", line: `Role: ${str(d.role ?? d.feature)}. Reason: ${str(d.reason)}.` }),
  staffRiskyAction: (d) => ({ subject: `A staff action was taken: ${str(d.action)}`, line: `Reason: ${str(d.reason)}. ${AUDIT}` }),
  staffHeavyPaging: (d) => ({ subject: "Someone is paging through many people", line: `${str(d.pages)} pages today. ${AUDIT}` }),
  providerFailing: (d) => ({
    subject: `Orbit ${d.channel === "push" ? "push" : "email"} sending is failing`,
    line: `${str(d.failed)} of ${str(d.total)} ${d.channel === "push" ? "pushes" : "emails"} failed in the last hour. See Sentry and the provider’s status page.`,
  }),
  // Staff queue notices (HQ build plan PR 17, roles/access.ts tellQueue). They travel by email and push, so never a
  // person's name, contact or message, nor anything a request's sender typed before staff saw it: only an existing
  // event's title or host's name. Subjects take no vars.
  staffNewRequest: (d) => ({ subject: d.again ? "An event request came back" : "A new event request", line: `${QUEUE.staffNewRequest(d)} Answer it in HQ, Hosts, Requests.` }),
  staffVerifyAsked: () => ({ subject: "A new verify request", line: `${QUEUE.staffVerifyAsked()} Answer it in HQ, Hosts, Requests.` }),
  staffOwnerAsked: () => ({ subject: "A new request to change a host’s owner", line: `${QUEUE.staffOwnerAsked()} Answer it in HQ, Hosts, Requests.` }),
  staffNewSupport: (d) => ({ subject: "A new support message", line: QUEUE.staffNewSupport(d) }),
  staffNewReport: (d) => ({ subject: "A new report", line: QUEUE.staffNewReport(d) }),
  staffPayoutAsked: (d) => ({ subject: "A payout was asked for", line: QUEUE.staffPayoutAsked(d) }),
  staffRefundFailed: (d) => ({
    subject: "A refund failed",
    line: `${QUEUE.staffRefundFailed(d)} Orbit tries again each hour for a day; after that, send it again from HQ, Money, Refunds.`,
  }),
  // Answered in Razorpay's dashboard until HQ has its page (HQ23 D5).
  staffDispute: (d) => ({ subject: DISPUTE_SUBJECT[str(d.step)] ?? "A disputed payment", line: `${QUEUE.staffDispute(d)}${d.step === "won" || d.step === "lost" ? "" : " Answer it in Razorpay’s dashboard, Disputes."}` }),
};

// The data each kind's wording may use, as {name}, with a sample (Galaxy's preview and test send) and how it's shown
// when the code shows it other than as it is. Read off WORDS: a kind with no entry has no variables.
type Var = [sample: unknown, show?: (v: unknown) => string];
const method = (v: unknown) => METHOD[str(v)] ?? str(v);
const list = (v: unknown) => (Array.isArray(v) ? v.join(", ") : str(v));
const rupees = (v: unknown) => formatPrice(Number(v) || 0);
const ROLE: Record<string, string> = { admin: "Admin", desk: "Desk", crew: "Crew", lead: "Event lead" };
const roleName = (v: unknown) => ROLE[str(v)] ?? str(v);
const H: Record<string, Var> = { hostName: ["Open Mic Club"] };
const R: Record<string, Var> = { reason: ["It broke the house rules"] };
// Staff queue lines (WORDS, STAFF_INBOX): the inbox and push say these; the email adds where to act.
const SUPPORT_APP: Record<string, string> = { orbit: "the Orbit app", launch: "Orbit Event Partner", station: "Orbit Play Partner" };
const REASON: Record<string, string> = { misleading: "misleading", scam: "a scam", unsafe: "unsafe", offensive: "offensive", spam: "spam", other: "another reason", inPhoto: "the person who reported it is in it", under18: "someone in it is under 18" };
const QUEUE = {
  staffNewRequest: (d: Data) => (d.again ? "An event request came back with the changes." : "A new event request is waiting."),
  staffVerifyAsked: () => "A host asked to be verified.",
  staffOwnerAsked: () => "An Admin asked to be their host’s owner.",
  staffNewSupport: (d: Data) => `A new message on Help from ${SUPPORT_APP[str(d.app)] ?? "the Orbit app"} is waiting.`,
  staffNewReport: (d: Data) => `${d.about === "person" ? `Someone in the room for ${str(d.title)}` : `${d.about === "photo" ? "A photo on " : ""}${str(d.title)}`} was reported: ${REASON[str(d.reason)] ?? "another reason"}.`,
  staffPayoutAsked: (d: Data) => `${str(d.name)} asked for a payout of ${rupees(d.amountPaise)}${d.title ? ` for ${str(d.title)}` : ""}.`,
  // One a day per event (payments/routes.ts refundFailedNotice), so an event's refunds failing together tell staff once.
  staffRefundFailed: (d: Data) => (d.title ? `Refunds on ${str(d.title)} are failing.` : `A refund of ${rupees(d.amountPaise)} failed.`),
  // `title`: the event's, or the venue's name on slot money; none on a payment that isn't a sale of ours (payments/disputes.ts).
  staffDispute: (d: Data) => {
    const what = `${rupees(d.amountPaise)}${d.title ? ` for ${str(d.title)}` : ""}`;
    if (d.step === "won" || d.step === "lost") return `The dispute on a payment of ${what} was ${d.step}.`;
    const by = d.respondBy ? ` Reply by ${dayTime(d.respondBy)}${d.step === "dueSoon" ? ", or it’s lost" : ""}.` : "";
    return `A buyer’s bank is questioning a payment of ${what}.${by}`;
  },
};
const DISPUTE_SUBJECT: Record<string, string> = {
  opened: "A disputed payment to answer", dueSoon: "A disputed payment is due within a day", won: "A disputed payment was won", lost: "A disputed payment was lost",
};
const T: Record<string, Var> = { title: ["Open Mic Night"] };
const SOON = "2026-12-05T13:30:00.000Z"; // 5 Dec, 7:00 pm in India
export const VARS: Partial<Record<NoticeKind, Record<string, Var>>> = {
  signInMethodChanged: { change: ["added"], method: ["passkey", method] },
  signInMethodChangeHeld: { change: ["remove"], method: ["passkey", method], until: [SOON, day] },
  phoneMovedAway: { phone: ["+919876543210", (v) => str(v).slice(-4)] },
  deletionScheduled: { dueAt: [SOON, day] },
  accountSuspended: { ...R, until: [SOON, day] },
  teamInvite: H,
  teamInviteWithdrawn: { ...H, contact: ["riya@example.com"] },
  teamAccepted: { name: ["Riya Kapoor"] },
  teamRoleStarted: { ...H, role: ["admin", roleName] },
  teamRemoved: H,
  teamLeft: { ...H, name: ["Riya Kapoor"] },
  hostStatus: { ...H, status: ["live"] },
  hostVerified: H,
  hostUnverified: { ...H, ...R },
  hostVerifyDeclined: { ...H, ...R },
  hostOwnerOffered: { ...H, name: ["Riya Kapoor"], until: [SOON, day] },
  hostOwnerAsked: { ...H, name: ["Riya Kapoor"], why: ["left", ownerWhy], from: [SOON, day] },
  hostOwnerClosed: { ...H, name: ["Riya Kapoor"], ask: [true], how: ["declined"], ...R, until: [SOON, day] },
  ownerChange: { ...H, name: ["Riya Kapoor"], you: ["old"], how: ["handover"], until: [SOON, day] },
  hostSuspended: { ...H, ...R },
  hostLifted: H,
  hostParentSet: { ...H, parentName: ["City Arts Collective"] },
  eventRequestAnswered: { decision: ["approved"], name: ["Open Mic Club"], ...R },
  soldOutWhilePaying: { reason: ["fewLeft", (v) => UNCONFIRMED[str(v)] ?? str(v)] },
  paidTwice: {},
  eventCancelled: { ...T, ...R, refundPaise: [49900, rupees] },
  eventChanged: { ...T, ...H, startsAt: [SOON, dayTime], was: ["2026-12-04T13:30:00.000Z", dayTime], venue: ["The Courtyard"], refundUntil: [SOON, day] },
  seriesDatesAdded: { ...H, ...T },
  showUpdate: { ...H, ...T, actName: ["Tara Menon"], change: ["added"], name: ["Riya Kapoor"], start: [SOON, dayTime], venue: ["The Courtyard"], later: [0] },
  actLeft: { ...H, ...T, actName: ["Tara Menon"], start: [SOON, day], later: [0] },
  takenOff: { ...T, what: ["photo"], ...R },
  refundSent: { amountPaise: [49900, rupees] },
  refundRequested: { ...T, amountPaise: [120000, rupees], until: [SOON, dayTime] },
  refundApproved: { ...T, amountPaise: [120000, rupees] },
  refundDeclined: { ...T, reason: ["The show is still on, and tickets aren’t refundable"] },
  payoutPaid: { amountPaise: [1250000, rupees], utr: ["HDFCN52026112612345"] },
  payoutCancelled: { amountPaise: [1250000, rupees], ...R },
  bankChanged: H,
  bankChecked: { ...H, state: ["verified"], ...R },
  feeChange: { ...H, plan: ["5+0"], feeIncluded: [false] },
  waitlistSeatsFree: { ...H, ...T },
  seatClaimed: { ...T, name: ["Riya Kapoor"] },
  seatUnclaimed: { ...T, name: ["Riya Kapoor"] },
  seatTakenBack: { ...T, refunded: [false], team: [""] },
  ticketPassed: { ...T, name: ["Riya Kapoor"] },
  slotReleased: { ...H, start: [SOON, dayTime] },
  slotConfirmed: { ...H, station: ["5-a-side"], start: [SOON, dayTime], code: ["K7QX2M4P"] },
  hostAnnouncement: { ...H, ...T, text: ["Doors open at 6:30, half an hour early."] },
  eventTomorrow: { ...T, startsAt: [SOON, time] },
  eventStartingSoon: T,
  thanksForComing: { ...T, letIn: [true] },
  inRoomAsk: T,
  inRoomConnected: T,
  inRoomRemoved: T,
  inRoomCardRemoved: { ...T, ...R },
  inRoomBarred: R,
  followedHostEvent: { ...H, ...T },
  savedEventOpens: { ...H, ...T },
  nearYou: { ...T, area: ["Jubilee Hills"], startsAt: [SOON, dayOf] },
  staffGrantAdded: { roles: [["Support", "Finance"], list], ...R },
  staffGrantStarted: { role: ["Support"], ...R },
  staffGrantEnded: { role: ["Support"], ...R },
  staffRiskyAction: { action: ["notifications all email off"], ...R },
  staffHeavyPaging: { pages: [42] },
  broadcastWaiting: { title: ["New this weekend"], audienceCount: [4210] },
  providerFailing: { channel: ["push"], failed: [12], total: [40] },
  staffNewRequest: { again: [false] },
  staffNewSupport: { app: ["orbit", (v) => SUPPORT_APP[str(v)] ?? str(v)] },
  staffNewReport: { about: ["event"], ...T, reason: ["misleading", (v) => REASON[str(v)] ?? str(v)] },
  staffPayoutAsked: { name: ["Open Mic Club"], ...T, amountPaise: [1250000, rupees] },
  staffRefundFailed: { ...T, amountPaise: [120000, rupees] },
  staffDispute: { step: ["opened"], ...T, amountPaise: [61594, rupees], respondBy: [SOON, dayTime] },
};
export const varsOf = (kind: string) => VARS[kind as NoticeKind] ?? {};
// Variables kept out of a kind's email subject: teamInvite's host name is typed by whoever invites (see WORDS).
// The staff queue kinds' names and titles too (their subjects take no vars).
export const SUBJECT_OFF: Partial<Record<NoticeKind, readonly string[]>> = {
  teamInvite: ["hostName"],
  staffNewReport: ["title"],
  staffPayoutAsked: ["name", "title"],
  staffRefundFailed: ["title"],
  staffDispute: ["title"],
};
// Channels whose code wording changes with the data (a decision, an end date or none, a fallback name), which one saved
// wording can't follow: edited in code only. Email is the subject + line; push and inbox the line, else the subject.
const ALL: readonly Channel[] = ["email", "push", "inbox"];
const BRANCHES: Partial<Record<NoticeKind, readonly Channel[]>> = {
  signInMethodChangeHeld: ALL,
  accountSuspended: ALL,
  teamAccepted: ALL, // Desk or Admin
  teamInvite: ALL, // to a host, or to one of its events
  teamRoleStarted: ALL, // on the host or an event
  teamRemoved: ALL, // from the host or an event
  teamLeft: ALL,
  hostParentSet: ALL,
  hostOwnerClosed: ALL, // an offer or an ask, and how it closed
  ownerChange: ALL, // by who's reading, and undone or not
  eventRequestAnswered: ALL,
  hostAnnouncement: ["email"],
  followedHostEvent: ["email"],
  providerFailing: ALL,
  soldOutWhilePaying: ALL, // the line follows the reason
  feeChange: ALL, // the line follows the plan and where the fee sits
  bankChecked: ALL, // verified or not
  orbitNews: ALL, // a broadcast's words are its own title and text
  orbitNotice: ALL,
  staffNewRequest: ALL, // new, or sent again
  staffNewReport: ALL, // a person, a photo, or an event or host
  staffPayoutAsked: ALL, // for an event or not
  staffRefundFailed: ALL, // with a title or not
  staffDispute: ALL, // each step has its own words
  eventCancelled: ALL, // money coming back or not
  thanksForComing: ALL, // let in, or not known to be
  eventChanged: ALL, // a place or none, a refund or none
  showUpdate: ALL, // put on, taken off, moved, cancelled or left
  takenOff: ALL, // a photo, or the winners
  actLeft: ALL, // one date, or later ones too
  refundRequested: ALL, // the host's to answer, or Orbit's
};
export const branches = (kind: string, channel: Channel) => BRANCHES[kind as NoticeKind]?.includes(channel) ?? false;
export const samplesOf = (kind: string): Data => Object.fromEntries(Object.entries(varsOf(kind)).map(([n, [v]]) => [n, v]));
// `text` with each of the kind's {name} filled from the data, shown as the code shows it.
export const fill = (text: string, vars: Record<string, Var>, data: Data) =>
  fillVars(text, Object.fromEntries(Object.entries(vars).map(([n, [, show = str]]) => [n, show(data[n])])));
const filled = (kind: string, text: string, data: Data) => fill(text, varsOf(kind), data);

// Galaxy's saved wording for (kind, channel), or null for the code's. A test send (Galaxy's "Send test to me", dedupe
// key test:…) carries its draft in the payload instead.
// ponytail: all rows cached per process for 60 s, cleared on save in this process, so the worker reads the table at most
// once a minute and another process sees a save within a minute; LISTEN/NOTIFY on save if it must be instant.
let cache: { until: number; rows: Map<string, Wording> } | null = null;
export const clearWording = () => void (cache = null);
export async function wordingFor(q: Db | Tx, kind: string, channel: Channel, sent?: { dedupeKey: string; payload: Data }) {
  if (sent?.dedupeKey.startsWith("test:")) {
    const draft = sent.payload._draft;
    return draft && typeof draft === "object" ? (draft as Wording) : null;
  }
  if (branches(kind, channel)) return null; // saved before it branched
  if (!cache || cache.until < Date.now()) {
    const rows = await q.select().from(notificationTemplates);
    cache = { until: Date.now() + 60_000, rows: new Map(rows.map((r) => [`${r.kind}:${r.channel}`, r])) };
  }
  return cache.rows.get(`${kind}:${channel}`) ?? null;
}

// The plain line for a kind with no wording yet, so a later slice can call it before its words land.
export const words = (kind: string, d: Data): Words => WORDS[kind as NoticeKind]?.(d) ?? { subject: "A message from Orbit", line: "Open Orbit to see it." };

const WHY = "You’re getting this because it’s about your Orbit account. Account and security emails can’t be switched off.";
const WHY_STAFF = "You’re getting this because you hold staff access on Orbit.";
const WHY_WAITLIST = "You’re getting this because you joined this event’s waitlist on Orbit. Leave it any time on the event’s page.";
const WHY_EVENT = "You’re getting this because you have a ticket for this event on Orbit.";

// What each email switch's emails are about, to follow "emails about" (the app's switches,
// app/src/app/account/notifications.tsx).
export const SWITCH_ABOUT: Record<EmailSwitch, string> = {
  reminders: "events you’re going to or saved",
  follows: "hosts you follow",
  announcements: "host announcements",
  orbit: "news from Orbit",
  yourHosts: "your hosts",
};
// An optional email's switch: not Must, not the one-off welcome, and governed by an email switch. Null for the rest,
// and for a kind the catalog doesn't know (a row left from an older build).
export const optionalSwitch = (kind: NoticeKind): EmailSwitch | null => {
  const def = KINDS[kind] as (typeof KINDS)[NoticeKind] | undefined;
  if (!def || def.level === "must" || kind === "welcome") return null;
  return (EMAIL_SWITCHES as readonly string[]).includes(def.switch ?? "") ? (def.switch as EmailSwitch) : null;
};

// The unsubscribe token: {u, s} and its HMAC, keyed apart from every other use of AUTH_SECRET. No expiry, so an old
// email's link still works.
const unsubKey = (secret: string) => createHmac("sha256", secret).update("orbit-unsubscribe-v1").digest();
const mac = (secret: string, payload: string) => createHmac("sha256", unsubKey(secret)).update(payload).digest();
export const unsubscribeToken = (secret: string, u: string, s: EmailSwitch) => {
  const payload = Buffer.from(JSON.stringify({ u, s })).toString("base64url");
  return `${payload}.${mac(secret, payload).toString("base64url")}`;
};
export const readUnsubscribeToken = (secret: string, t: string): { u: string; s: EmailSwitch } | null => {
  const [payload, sig, extra] = t.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const want = mac(secret, payload);
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const v = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u?: unknown; s?: unknown };
    return typeof v.u === "string" && (EMAIL_SWITCHES as readonly unknown[]).includes(v.s) ? { u: v.u, s: v.s as EmailSwitch } : null;
  } catch {
    return null;
  }
};

// Which banner an email carries: its group's, unless listed here. null is the logo alone: bad news (a party photo over
// "is cancelled" reads as a joke) and staff alerts. A kind whose news can go either way keeps a banner, since every line
// is neutral.
const GROUP_BANNER = { account: "account", booking: "tickets", events: "plans", following: "more", host: "hosts", staff: null } as const satisfies Record<
  (typeof KINDS)[NoticeKind]["group"],
  Banner | null
>;
const KIND_BANNER: Partial<Record<NoticeKind, Banner | null>> = {
  welcome: "more",
  teamInvite: "hosts",
  teamInviteWithdrawn: "hosts",
  eventRequestAnswered: "hosts",
  staffInvite: "careers",
  slotConfirmed: "play",
  // Money
  paymentReceipt: "money",
  paymentFailed: "money",
  soldOutWhilePaying: "money",
  paidTwice: "money",
  refundApproved: "money",
  refundFailed: "money",
  refundSent: "money",
  refundRequested: "money",
  payoutPaid: "money",
  payoutCancelled: "money",
  bankChecked: "money",
  bankChanged: "money",
  disputeHold: "money",
  feeChange: "money",
  // Bad news
  accountSuspended: null,
  accountDeleted: null,
  inRoomCardRemoved: null,
  inRoomBarred: null,
  refundDeclined: null,
  bookingCancelled: null,
  seatTakenBack: null,
  slotReleased: null,
  slotCancelledByVenue: null,
  eventCancelled: null,
  orbitNotice: null, // staff's own words: an outage as easily as good news
  teamRemoved: null,
  hostUnverified: null,
  hostVerifyDeclined: null,
  hostOwnerAsked: null,
  hostOwnerClosed: null,
  ownerChange: null, // the old owner may not have meant it
  hostSuspended: null,
  eventTakenDown: null,
  loveRemoved: null,
  venueDeclined: null,
  showUpdate: null, // taken off or cancelled as often as put on
  actLeft: null,
};
export const bannerFor = (kind: string): Banner | null => {
  const k = kind as NoticeKind;
  return Object.hasOwn(KIND_BANNER, k) ? (KIND_BANNER[k] ?? null) : Object.hasOwn(KINDS, k) ? GROUP_BANNER[KINDS[k].group] : null;
};

// `unsubscribe`: an optional email's switch and its one-click link, which go in the footer and the List-Unsubscribe
// headers.
// `w`: Galaxy's email wording, if any.
export function emailFor(kind: string, data: Data = {}, site = SITE, unsubscribe?: { s: EmailSwitch; link: string }, w?: Wording | null) {
  const code = words(kind, data);
  const subject = w?.subject ? filled(kind, w.subject, data) : code.subject;
  const line = w ? filled(kind, w.body, data) : (code.line ?? "");
  const group = KINDS[kind as NoticeKind]?.group;
  const why = unsubscribe
    ? `You’re getting this because emails about ${SWITCH_ABOUT[unsubscribe.s]} are on. Stop them: ${unsubscribe.link}`
    : group === "staff"
      ? WHY_STAFF
      : group === "events"
        ? WHY_EVENT
        : kind === "waitlistSeatsFree"
          ? WHY_WAITLIST
          : WHY;
  // An offer or an ask to be a host's owner: the Console has both, whatever build of the app they have (EVENT27).
  const console = (kind === "hostOwnerOffered" || kind === "hostOwnerAsked") && data.hostId;
  const button =
    kind === "waitlistSeatsFree" && data.slug
      ? { href: `${site}/event/${encodeURIComponent(str(data.slug))}/book`, label: "Book now" }
      : console
        ? { href: `${CONSOLE}/${encodeURIComponent(str(data.hostId))}`, label: "Open the Console" }
        : undefined;
  // Names kept out of the subject stay out of the inbox preview too.
  let html = frame({ banner: bannerFor(kind), plainPreview: Object.hasOwn(SUBJECT_OFF, kind), subject, heading: subject, lead: esc(line), button, why }, site);
  if (unsubscribe) html = html.replace(esc(unsubscribe.link), `<a class="t2" href="${esc(unsubscribe.link)}" style="color:inherit">${esc(unsubscribe.link)}</a>`);
  const text = [subject, ...(line ? ["", line] : []), ...(button ? ["", `${button.label}: ${button.href}`] : []), "", why, `Terms: ${site}/terms · Privacy: ${site}/privacy`, "© 2027 Unusual Studios Private Limited"].join("\n");
  const headers = unsubscribe && { "List-Unsubscribe": `<${unsubscribe.link}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
  return { subject, html, text, replyTo: CONTACT, ...(headers ? { headers } : {}) };
}

// `opens`: the app's Opens shape (app/src/inbox.ts), the catalog's target with its id from the data; null when the id
// isn't there (the row then shows its whole text).
// The row's picture isn't stored: GET /me/inbox reads it from these ids each time (me-notifications.ts picturesOf).
export function opensFor(kind: NoticeKind, data: Data = {}) {
  const to = KINDS[kind].opens;
  const id = (key: string) => (typeof data[key] === "string" && data[key] ? (data[key] as string) : null);
  switch (to) {
    case null:
      return null;
    case "ticket":
    case "refund":
    case "event":
    case "room": {
      const event = id("eventId");
      return event ? { to, event } : null;
    }
    case "book": {
      // `event` as the app's Opens names it, but the slug: its booking sheet is /book/<slug>, in builds before this too.
      const event = id("slug");
      return event ? { to, event } : null;
    }
    case "slot": {
      const venue = id("venueId");
      return venue ? { to, venue } : null;
    }
    case "slotTicket": {
      const slot = id("claimId");
      const host = id("hostId"); // for the row's picture (picturesOf)
      return slot && host ? { to, slot, host } : null;
    }
    case "host":
    case "shows": {
      const host = id("hostId");
      return host ? { to, host } : null;
    }
    case "today": {
      // Play Partner's Today, on the venue it's about (the person may hold seats at several).
      const host = id("hostId");
      return host ? { to, host } : { to };
    }
    default:
      return { to };
  }
}

// HQ's inbox rows for the staff kinds: one short line each, where the email's line alone ("Role: Support. Reason: …")
// wouldn't say what happened. The same data as the email; the audit log pointer stays in the email. Worded when the row
// is written, so only today's payloads.
const STAFF_INBOX: Partial<Record<NoticeKind, (d: Data) => string>> = {
  staffGrantAdded: (d) => `Staff access given: ${list(d.roles)}. ${because(d)}`,
  staffGrantStarted: (d) => `Staff access started: ${str(d.role)}. ${because(d)}`,
  staffGrantEnded: (d) => `Staff access ended: ${str(d.role)}. ${because(d)}`,
  staffRiskyAction: (d) => `Staff action: ${str(d.action)}. ${because(d)}`,
  staffHeavyPaging: (d) => `Someone paged through ${str(d.pages)} pages of people today.`,
  broadcastWaiting: (d) => `“${str(d.title)}” to ${str(d.audienceCount)} ${Number(d.audienceCount) === 1 ? "person" : "people"} is waiting for a second person.`,
  providerFailing: (d) => `${d.channel === "push" ? "Push" : "Email"} is failing: ${str(d.failed)} of ${str(d.total)} failed in the last hour.`,
  ...QUEUE,
};
// "Reason: …" ending in one stop, whether or not the reason brought its own.
const because = (d: Data) => {
  const r = str(d.reason).trim();
  return `Reason: ${r}${/[.!?]$/.test(r) ? "" : "."}`;
};

// `w`: Galaxy's inbox wording, if any. The sender stays the code's.
export function inboxFor(kind: NoticeKind, data: Data = {}, w?: Wording | null) {
  const { subject, line } = words(kind, data);
  const base: { text: string; fromName: string; opens: ReturnType<typeof opensFor>; title?: string; body?: string } = {
    text: w ? filled(kind, w.body, data) : (STAFF_INBOX[kind]?.(data) ?? (line || subject)),
    fromName: str(data.hostName) || "Orbit",
    opens: opensFor(kind, data),
  };
  // A broadcast's title leads: "Title: text" in the inbox, the push's title.
  if (kind === "orbitNews" || kind === "orbitNotice") return { ...base, text: `${subject}: ${line}`, title: subject, body: line };
  return base;
}

// A push: the sender as its title and the inbox's words (a broadcast: its title and text), or Galaxy's push wording.
export function pushFor(kind: NoticeKind, data: Data = {}, w?: Wording | null) {
  const i = inboxFor(kind, data);
  return { title: w?.title ? filled(kind, w.title, data) : i.title ?? i.fromName, body: w ? filled(kind, w.body, data) : i.body ?? i.text, opens: i.opens };
}
