// The claim page's own lines, as they're drawn (docs/design/website/ticket/claim-*). They stand in place of the API's for
// those exact answers only (rules.ts), which are in api/src/claims.ts.

export const GONE = { title: "This link isn’t open any more", line: "Someone may have claimed it already. Ask your friend for a new one." };
/** When it closed between looking and claiming, and they do have a ticket for it: the API's own second line. */
export const MAYBE_YOURS = "If you claimed it, the ticket is in your Tickets.";
export const DOWN = { title: "This page can’t load right now", line: "Try again in a minute." };
