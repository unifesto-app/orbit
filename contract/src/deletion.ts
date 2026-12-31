// What people read before deleting their account: what goes, what is wiped from what stays, and what stays. The one
// copy: GET /me/deletion sends it to the apps, the Console and heyorbit.in/account, which print each list as it comes,
// and heyorbit.in/delete-account and /privacy print it signed out (so a change here is one to the policy: move its date,
// PRIVACY_UPDATED, web/src/app/site.ts). It says what the day-30 sweep does (runDeletions,
// api/src/auth/deletion.ts), so change them together. "That day" is the day the account goes, which every screen says first.
// The ticket lines: a ticket stays good until the sweep, but don't say "from its link": the app never shows one and a slot
// has none. A screenshot works at every door (the QR and code never change), and signing in again shows the ticket, with
// an online event's join link, without keeping the account. One for an event under way that day is cancelled unrefunded.
export const DELETION = {
  deleted: [
    "Tickets for anything not over by that day: they're cancelled, and paid ones come back in full unless it has started",
    "Friends' seats on those refunded tickets, and on a hackathon team you lead",
    "Sign-in methods and passkeys",
    "Sessions",
    "Saved events, lists and events you're interested in",
    "Events you loved, waitlists you joined and alerts for free slots",
    "Your inbox and notification settings",
    "What you asked Ask Orbit, and your activity on Orbit",
    "Roles on hosts and staff access",
    "Hosts you follow",
    "Photo",
    "Requests to host, to be verified, or to own a host, that weren't approved",
    "Messages to Orbit support and our replies",
    "Room cards, connections and blocks",
    "Papers you were asked to sign and didn't",
  ],
  scrubbed: ["Name", "Phone", "Email", "Date of birth", "Gender", "City", "Interests"],
  kept: [
    "Tickets for before that day: they still work, but you'll be signed out, so take a screenshot or sign in again to see them",
    "Bookings, payments, refunds and payouts, with your details wiped, for 8 years as our books of account",
    "Reports you sent, without your notes",
    "Papers you signed, as you signed them, since they're a legal record",
  ],
};
