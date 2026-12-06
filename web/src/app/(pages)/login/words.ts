// How sign-in and the account page say numbers, places and days, as the app does (app/src/signin.ts, account/rules.ts).

// "+91 98765 43210"
export const showPhone = (e164: string) => `+91 ${e164.slice(3, 8)} ${e164.slice(8)}`;
// Where a code went.
export const sentTo = (to: string) => (to.startsWith("+") ? `On WhatsApp to ${showPhone(to)}` : `Emailed to ${to}`);
// "6 January 2027", in India.
export const longDay = (at: string | number) => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
// The day a deletion asked for now runs: 30 days on (api/src/auth/deletion.ts, GRACE_DAYS).
export const deletesOn = () => longDay(Date.now() + 30 * 24 * 3600 * 1000);
