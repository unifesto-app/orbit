import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { type At, atOf, backTo, bornSays, bornShown, cameFor, eventShown, onTonight, onwards, type Refusal, type Says, saysOf, SENTENCES, shutOf, sinceLine, tonightsPick, welcome, whenLine } from "./app/(new)/_login/rules.ts";
import { safeNext } from "./session.ts";

// Sign-in's rules (docs/design/website/login/).

const NOW = Date.parse("2027-01-02T12:30:00.000Z"); // Sat 2 Jan 2027, 6 PM in India
const LINK = "Ab3_-xAb3_-xAb3_-xAb3_-xAb3_-xAb";

test("cameFor says what they came for from the address alone", () => {
  const cases: [string, string, string, string, string][] = [
    ["/event/late-laughs-ab12/book?ticket=0f8fad5b", "event", "late-laughs-ab12", "Sign in to book", "Back to your booking."],
    ["/event/late-laughs-ab12", "event", "late-laughs-ab12", "Sign in to carry on", "Back to where you were."],
    ["/h/punchline-ab12", "host", "punchline-ab12", "Sign in to follow", "Back to where you were."],
    ["/h/green-box-ab12?day=2027-01-03&at=20", "host", "green-box-ab12", "Sign in to book", "Back to your booking."],
    ["/h/green-box-ab12/book/e0000000-0000-4000-8000-000000000001", "host", "green-box-ab12", "Sign in to carry on", "Back to your booking."],
    [`/claim/${LINK}`, "claim", LINK, "Sign in to claim it", "Back to where you were."],
    [`/door/${LINK}`, "door", LINK, "Sign in to pay", "Back to where you were."],
    ["/account", "none", "", "Sign in or sign up", "Opening your account."],
    ["/", "none", "", "Sign in or sign up", "Back to where you were."],
    ["/explore?q=jam", "none", "", "Sign in or sign up", "Back to where you were."],
    ["/event/", "none", "", "Sign in or sign up", "Back to where you were."],
    ["/event/a/book/more", "none", "", "Sign in or sign up", "Back to where you were."],
    ["/claim/a/b", "none", "", "Sign in or sign up", "Back to where you were."],
  ];
  for (const [next, kind, key, title, done] of cases) assert.deepEqual(cameFor(next), { kind, key, title, done }, next);
  // What another site would send is the account page's by the time it's read
  for (const bad of ["//evil.example/event/x", "https://evil.example/claim/x", "/.//evil.example", null]) assert.equal(cameFor(safeNext(bad)).done, "Opening your account.", String(bad));
});

const at = (d: string) => new Date(`${d}:00+05:30`).toISOString();
const ev = (startsAt: string, endsAt: string, x: object = {}) => ({ startsAt: at(startsAt), endsAt: at(endsAt), place: { venue: "The Courtyard", area: "Jubilee Hills", city: "Hyderabad" }, minAge: null, wide: "w", poster: "p", title: "Late Laughs", host: { verified: true }, ...x }) as never;

test("whenLine says the day, the hour and the place", () => {
  assert.equal(whenLine(ev("2027-01-02T21:00", "2027-01-02T23:00"), NOW), "Tonight, 9 PM, The Courtyard");
  assert.equal(whenLine(ev("2027-01-03T19:30", "2027-01-03T23:00"), NOW), "Tomorrow, 7:30 PM, The Courtyard");
  assert.equal(whenLine(ev("2027-01-08T20:00", "2027-01-08T23:00"), NOW), "Fri 8 Jan, 8 PM, The Courtyard");
  assert.equal(whenLine(ev("2027-01-02T17:00", "2027-01-02T23:00"), NOW), "On now, The Courtyard");
  assert.equal(whenLine(ev("2027-01-02T21:00", "2027-01-02T23:00", { place: null }), NOW), "Tonight, 9 PM, Online");
  assert.equal(whenLine(ev("2027-01-02T15:00", "2027-01-02T16:00"), Date.parse(at("2027-01-02T10:00"))), "Today, 3 PM, The Courtyard");
  assert.equal(onTonight(ev("2027-01-02T19:00", "2027-01-02T21:00"), NOW), "On tonight, 7 PM, The Courtyard");
  assert.equal(onTonight(ev("2027-01-02T17:00", "2027-01-02T21:00"), NOW), "On now, The Courtyard");
});

test("tonight's event is on today, not over, has a picture, and is never 21+", () => {
  const over = ev("2027-01-02T10:00", "2027-01-02T12:00"), adult = ev("2027-01-02T19:00", "2027-01-02T21:00", { minAge: 21 }), bare = ev("2027-01-02T19:00", "2027-01-02T21:00", { wide: null, poster: null });
  const poster = ev("2027-01-02T20:00", "2027-01-02T22:00", { wide: null }), later = ev("2027-01-03T20:00", "2027-01-03T22:00"), eighteen = ev("2027-01-02T19:00", "2027-01-02T21:00", { minAge: 18 });
  assert.equal(tonightsPick([over, adult, bare, poster, later], NOW), poster);
  assert.equal(tonightsPick([eighteen, poster], NOW), eighteen);
  assert.equal(tonightsPick([over, adult, bare, later], NOW), undefined);
  assert.equal(tonightsPick([], NOW), undefined);
  const anyones = ev("2027-01-02T18:30", "2027-01-02T21:00", { host: { verified: false } });
  assert.equal(tonightsPick([anyones, poster], NOW), poster);
});

// Anyone can open a host and put any picture on an event: beside the field one could say "send us your code" (security
// look, 2 Jan 2027).
test("only a verified host's picture stands beside the field", () => {
  const day = ["2027-01-02T19:00", "2027-01-02T21:00"] as const, anyones = { host: { verified: false } };
  assert.deepEqual(eventShown(ev(...day), "x"), { picture: "w", poster: false, name: "Late Laughs", line: "x" });
  assert.deepEqual(eventShown(ev(...day, { wide: null }), "x"), { picture: "p", poster: true, name: "Late Laughs", line: "x" });
  assert.equal(eventShown(ev(...day, anyones), "x").picture, null);
  assert.equal(eventShown(ev(...day, { wide: null, ...anyones }), "x").picture, null);
  assert.match(read("(new)/_login/data.ts"), /picture: h\.verified \? h\.banner : null/);
  assert.doesNotMatch(read("(new)/_login/data.ts"), /\.(?:wide|poster|logo)\b/); // an event's only through eventShown
});

// Each of the API's answers, in its own words (api/src/auth/routes.ts), and what the drawings show for it.
const no = (code: string, error: string, x: Partial<Refusal> = {}): Refusal => ({ code, error, ...x });
const TOO_MANY = no("tooMany", "Too many codes sent. Try again tomorrow, or sign in another way.");
const PAUSED = no("paused", "Codes by WhatsApp are paused until midnight. Use your email instead.");
const TRIES = no("tooMany", "Too many tries. Wait 15 minutes, then send a new code.");
const DOWN = no("notSent", "Codes by WhatsApp aren't working right now. Use your email instead.");
const UNSENT = no("notSent", "We couldn't send a WhatsApp message to that number. Check it's on WhatsApp, or use your email instead.");

test("saysOf shows the drawn words, and the way on, for every answer", () => {
  const cases: [Refusal, At, "phone" | "email", Says][] = [
    [TOO_MANY, "start", "phone", { bold: "Too many codes sent.", text: "Try again tomorrow.", ask: true, act: "email" }],
    [TOO_MANY, "start", "email", { bold: "Too many codes sent.", text: "Try again tomorrow.", act: "phone" }],
    [TOO_MANY, "number", "phone", { bold: "Too many codes sent.", text: "Try again tomorrow.", act: "off" }],
    [PAUSED, "start", "phone", { bold: "Codes by WhatsApp are paused until midnight.", text: undefined, ask: true, act: "email" }],
    [PAUSED, "number", "phone", { bold: "Codes by WhatsApp are paused until midnight.", text: "Come back after that, and sign in again.", act: "off", still: true }],
    [DOWN, "start", "phone", { bold: "Codes by WhatsApp aren’t working right now.", text: undefined, ask: true, act: "email" }],
    [DOWN, "number", "phone", { bold: "Codes by WhatsApp aren’t working right now.", text: "Come back later, and sign in again.", act: "off", still: true }],
    [no("notSent", "Codes by email aren't working right now. Use your phone number instead."), "start", "email", { bold: "Codes by email aren’t working right now.", text: "Use your phone number instead.", act: "phone" }],
    [UNSENT, "start", "phone", { bold: "We couldn’t send a WhatsApp message to that number.", text: "Check it’s on WhatsApp, or use your email instead.", link: "email" }],
    [UNSENT, "number", "phone", { bold: "We couldn’t send a WhatsApp message to that number.", text: "Check it’s on WhatsApp." }],
    [no("notSent", "We couldn't send an email to that address. Check it, or use your phone number instead."), "start", "email", { bold: "We couldn’t send an email to that address.", text: "Check it, or use your phone number instead.", link: "phone" }],
    [no("tryLater", "A lot of codes are going out right now. Try again in a minute.", { retryIn: 60 }), "start", "phone", { bold: "A lot of codes are going out right now.", text: undefined, act: "off", wait: 60 }],
    [no("unproven", "We couldn't check this came from Orbit. Update the app, or reload the page, and try again."), "start", "phone", { bold: "We couldn’t check this came from Orbit.", text: "Reload the page, and try again.", act: "reload", still: true }],
    [no("notOpen", "Orbit isn't open yet. We'll let you know as soon as it is."), "start", "phone", { bold: "Orbit isn’t open yet.", text: "We’ll let you know as soon as it is.", act: "off", still: true }],
    [no("offline", "Can’t reach Orbit right now. Check your connection and try again."), "start", "phone", { bold: "Can’t reach Orbit right now.", text: "Check your connection and try again.", act: "again" }],
    [no("expired", "That took too long. Start signing in again."), "start", "phone", { bold: "That took too long.", text: "Start signing in again." }],
    [no("wrongCode", "That code isn't right. Check the latest message, or send a new code."), "code", "phone", { bold: "That code isn’t right.", text: "Check the latest message, or send a new code.", sent: true }],
    [no("codeExpired", "That code has expired. Send a new one."), "code", "phone", { bold: "That code has expired.", text: "A code lasts 10 minutes.", sent: true, act: "resend", still: true }],
    [TRIES, "code", "phone", { bold: "Too many tries.", text: "Wait 15 minutes, then send a new code.", ask: true, act: "email", still: true }],
    [TRIES, "code", "email", { bold: "Too many tries.", text: "Wait 15 minutes, then send a new code.", act: "phone", still: true }],
    [TRIES, "number", "phone", { bold: "Too many tries.", text: "Wait 15 minutes, then send a new code.", act: "off", still: true }],
    [no("phoneTaken", "That number signs in to another Orbit account. Use a different number."), "number", "phone", { bold: "That number signs in to another Orbit account.", text: "Use a different number.", act: "renumber", still: true }],
    [no("notAllowed", "That wording isn't allowed on Orbit."), "name", "phone", { bold: "That wording isn’t allowed on Orbit.", text: "Use the name you go by.", act: "off" }],
    [no("taken", "That number or email was just used for another account. Start signing in again."), "born", "phone", { bold: "That number or email was just used for another account.", text: "Start signing in again.", act: "restart", still: true }],
    [no("emailTaken", "That email signs in to another Orbit account."), "link", "phone", { bold: "That email signs in to another Orbit account.", text: "You’re signed in with your number.", act: "on" }],
    [no("late", "This question timed out. You’re signed in."), "keep", "phone", { bold: "This question timed out.", text: "You’re signed in. You can still keep your account from its page.", act: "on" }],
    [no("late", "This question timed out. You’re signed in."), "link", "phone", { bold: "This question timed out.", text: "You’re signed in. You can add the email in the app.", act: "on" }],
    [no("late", "This question timed out. You’re signed in."), "keep", "phone", { bold: "This question timed out.", text: "You’re signed in. You can still keep your account from its page.", act: "on" }],
    [no("server", "Something went wrong on our side. Try again in a minute."), "born", "phone", { bold: "Something went wrong on our side.", text: "Try again in a minute.", act: "again" }],
    [no("stale", "Reload the page and try again."), "code", "phone", { bold: "Reload the page and try again.", text: undefined, act: "reload", still: true }],
    // An answer nobody drew is the API's words, and the button still sends
    [no("invalid", "Enter a 10-digit mobile number or an email address."), "start", "phone", { bold: "Enter a 10-digit mobile number or an email address.", text: undefined }],
    [no("expired", "That took too long. Start signing in again."), "link", "phone", { bold: "That took too long.", text: "Start signing in again.", act: "on" }],
  ];
  for (const [r, where, to, want] of cases) assert.deepEqual(saysOf(r, where, to), want, `${r.code} at ${where} by ${to}`);
});

// "Is this you?" has two answers on its two buttons, and yes opens someone's account. If either couldn't be sent, neither
// button may come to stand for the other (review, 2 Jan 2027: a failed "Not me" left a Try again that said yes).
test("an answer that failed at Is this you? never changes what its buttons do", () => {
  for (const r of [no("offline", "Can’t reach Orbit right now. Check your connection and try again."), no("server", "Something went wrong on our side. Try again in a minute.")]) assert.equal(saysOf(r, "whose", "phone").act, undefined, r.code);
});

// Signed in, with a question left: whatever happens to it, they go on. A reload would only ask them to sign in again.
test("a question after signing in never holds anyone", () => {
  for (const at of ["link", "keep"] as const)
    for (const r of [no("late", "This question timed out. You’re signed in."), no("stale", "Reload the page and try again."), no("expired", "That took too long. Start signing in again."), no("notPending", "Nothing to keep.")]) assert.equal(saysOf(r, at, "phone").act, "on", `${r.code} at ${at}`);
});

test("atOf: each step is itself, but a number being added and its code are the number's", () => {
  for (const at of ["start", "whose", "name", "born", "link", "keep"] as const) for (const signup of [true, false]) assert.equal(atOf(at, signup), at);
  assert.equal(atOf("phone", true), "number");
  assert.equal(atOf("code", true), "number");
  assert.equal(atOf("code", false), "code");
  for (const at of ["in", "shut"] as const) assert.equal(atOf(at, false), "start");
});

test("an answer leads back to the question it's about, and only there", () => {
  const all = ["start", "number", "code", "whose", "name", "born", "link", "keep"] as const;
  for (const at of all) assert.equal(backTo(no("expired", "x"), at, true), at === "link" || at === "keep" ? null : "start", at);
  assert.equal(backTo(no("phoneTaken", "x"), "number", true), "phone");
  assert.equal(backTo(no("phoneTaken", "x"), "code", false), null);
  assert.equal(backTo(no("notAllowed", "x"), "born", true), "name");
  for (const code of ["wrongCode", "offline", "server", "taken", "tooMany"]) for (const at of all) assert.equal(backTo(no(code, "x"), at, true), null, `${code} at ${at}`);
});

// The last code may still work: the field and Continue stay, whatever happened to the new one.
test("a new code that couldn't be sent never takes the field away", () => {
  for (const r of [TOO_MANY, PAUSED, DOWN, UNSENT, no("unproven", "We couldn't check this came from Orbit. Update the app, or reload the page, and try again."), no("offline", "Can’t reach Orbit right now. Try again in a minute.")]) {
    const s = saysOf(r, "code", "phone", true);
    assert.equal(s.act, undefined, r.error);
    assert.equal(s.still, undefined, r.error);
  }
  assert.equal(saysOf(TOO_MANY, "code", "phone", true).link, "email");
});

// The drawn words stand in for these sentences only. If the API says one another way, its own words show: so the test
// reads the API's source, and a change there is a change to make here.
test("the API still says what the drawn words stand in for", () => {
  const api = ["auth/routes.ts", "words.ts", "http.ts"].map((f) => readFileSync(new URL(`../../api/src/${f}`, import.meta.url), "utf8")).join("\n");
  for (const s of Object.values(SENTENCES)) assert.ok(api.includes(`"${s}"`), s);
  for (const r of [TOO_MANY, PAUSED, TRIES, DOWN, UNSENT]) assert.ok((Object.values(SENTENCES) as string[]).includes(r.error), r.error);
  // "A code lasts 10 minutes." and "Try again in a minute."
  assert.match(readFileSync(new URL("../../api/src/auth/codes.ts", import.meta.url), "utf8"), /CODE_TTL = 10 \* MIN;/);
  assert.match(api, /"tryLater", "A lot of codes are going out right now\. Try again in a minute\.", \{ retryIn: 60 \}/);
  for (const code of ["wrongCode", "codeExpired", "unproven", "notOpen", "tryLater", "phoneTaken", "notAllowed", "taken", "emailTaken", "under18", "suspended"]) assert.ok(api.includes(`"${code}"`), code);
});

test("an account that can't be signed in to says which way, and when", () => {
  const why = "Selling tickets outside Orbit. User's request.";
  assert.deepEqual(shutOf(no("suspended", `Your account is suspended until 15 Jan: ${why}`, { until: "2027-01-15T06:00:00.000Z" }), NOW), { kind: "suspended", title: "Account suspended", bold: "Until 15 January", text: why });
  assert.equal(shutOf(no("suspended", "Your account is suspended until 15 Jan.", { until: "2028-01-15T06:00:00.000Z" }), NOW)?.bold, "Until 15 January 2028");
  assert.deepEqual(shutOf(no("suspended", `Your account is closed: ${why}`, { until: null }), NOW), { kind: "closed", title: "Account closed", text: why });
  assert.equal(shutOf(no("suspended", "Your account is closed.", { until: null }), NOW)?.text, undefined);
  assert.equal(shutOf(no("under18", "Orbit is for people 18 and over.", { opensOn: "2028-04-12" }), NOW)?.text, "Orbit is for people 18 and over. This account opens on 12 April 2028. Till then, a host can still add you to their event as a guest.");
  assert.equal(shutOf(no("under18", "Orbit is for people 18 and over."), NOW), null); // a date just typed: it's said there
  assert.equal(shutOf(no("wrongCode", "That code isn't right."), NOW), null);
});

test("a date of birth says the age, or why not, and nothing while it's half typed", () => {
  assert.deepEqual(bornSays("1999-04-12", false, false, NOW), { ok: true, age: 27 });
  assert.equal(bornSays("2009-01-02", false, false, NOW).ok, true); // 18 today
  assert.equal(bornSays("2009-01-03", false, false, NOW).bold, "You’re 17, and Orbit is for people 18 and over.");
  assert.equal(bornSays("2027-04-12", false, false, NOW).bold, "That day hasn’t come yet.");
  assert.deepEqual(bornSays("", false, true, NOW), { ok: false });
  assert.deepEqual(bornSays("", true, false, NOW), { ok: false });
  assert.equal(bornSays("", true, true, NOW).bold, "Check the date.");
  assert.deepEqual(bornSays("0019-04-12", false, false, NOW), { ok: false });
  assert.equal(bornSays("0019-04-12", false, true, NOW).text, "It needs a real day, month and year.");
  assert.equal(bornShown("1999-04-12"), "12 / 04 / 1999");
  assert.equal(bornShown(""), "dd / mm / yyyy");
});

test("who's in is greeted by the name they go by first", () => {
  assert.equal(welcome("Venkata Lakshmi", "2027-01-02T12:29:00.000Z", NOW), "Welcome, Venkata");
  assert.equal(welcome(" Aarav Mehta ", "2026-03-10T06:00:00.000Z", NOW), "Welcome back, Aarav");
  assert.equal(welcome(null, "2026-03-10T06:00:00.000Z", NOW), "Welcome back");
  assert.equal(sinceLine("2026-03-10T06:00:00.000Z"), "On Orbit since March 2026");
});

const read = (f: string) => readFileSync(new URL(`./app/${f}`, import.meta.url), "utf8");

// Sent before the page is ready, a form falls back to the browser's own submit: a GET would put the number or email in
// the address, the access log and the history. And a field with a name would be in that submit at all.
test("sign-in's form posts, and its fields have no names", () => {
  const src = readdirSync(new URL("./app/(new)/_login/", import.meta.url)).filter((f) => f.endsWith(".tsx")).map((f) => read(`(new)/_login/${f}`)).join("\n");
  const forms = src.match(/<form\b[^>]*/g) ?? [];
  for (const f of forms) assert.match(f, /method="post"/);
  const fields = src.match(/<(?:input|Line|Born)\b[\s\S]*?\/>/g) ?? [];
  assert.ok(forms.length === 1 && fields.length >= 6, `${forms.length} forms, ${fields.length} fields`);
  for (const i of fields) assert.doesNotMatch(i, /\sname=/);
});

// From here to here would never leave; anything else is the server's word, already held to this site.
test("onwards never leads back to sign-in", () => {
  for (const go of ["/login", "/login/", "/login//", "/login?next=%2Fevent%2Fx", "", undefined]) assert.equal(onwards(go), "/account", String(go));
  for (const go of ["/", "/event/x/book?ticket=1", "/login-help", "/h/login"]) assert.equal(onwards(go), go);
});

// Signed in, the tokens are kept before anything goes back to the page, which goes only where the server says.
test("sign-in keeps the tokens first and goes only where safeNext lets it", () => {
  const src = read("(new)/_login/actions.ts");
  const finish = src.slice(src.indexOf("async function finish("));
  assert.ok(finish.indexOf("keep(jar, step)") > 0 && finish.indexOf("keep(jar, step)") < finish.indexOf("return { questions"));
  assert.match(finish, /return \{ questions, go: safeNext\(next\), me:/);
  assert.doesNotMatch(src, /access: step|refresh: step/);
  const page = read("(new)/_login/sign-in.tsx");
  assert.match(page, /setOnTo\(onwards\(o\.go\)\)/);
  assert.deepEqual([...page.matchAll(/setOnTo\(|router\.\w+\([^)]*\)|location\.\w+\(?/g)].map((m) => m[0]), ["router.replace(onTo)", "setOnTo(", "location.reload("]);
});

// What the browser hears of the API's no: these fields, and never the whole of it.
test("a refusal passes on only what the page shows", () => {
  const no = /^const no = .*$/m.exec(read("(new)/_login/actions.ts"))![0];
  assert.deepEqual([...no.slice(no.indexOf("=> ({")).matchAll(/(\w+): e\./g)].map((m) => m[1]), ["error", "code", "until", "opensOn", "expired", "retryIn"]);
  assert.doesNotMatch(no, /\.\.\./);
});

// ?next= is anyone's to make up, and a claim's or the Door's link is as good as the ticket.
test("next is held to this site before anything reads it, and a link goes only in a body, as nobody", () => {
  const page = read("(plain)/login/page.tsx");
  assert.match(page, /const next = safeNext\(Array\.isArray\(given\) \? given\[0\] : given\);/);
  assert.equal(page.match(/\bgiven\b/g)!.length, 4); // read once, and used nowhere else
  const data = read("(new)/_login/data.ts");
  assert.ok(data.indexOf("TicketLink.safeParse({ link }).success) return null") < data.indexOf("await fetch("));
  assert.match(data, /method: "POST"/);
  assert.match(data, /body: JSON\.stringify\(\{ link \}\)/);
  assert.match(data, /cache: "no-store"/);
  assert.doesNotMatch(data, /use cache|cookies\(|authorization|console\./i);
});

// Next hands a page that was left its answers all the same.
test("a page that's left hears nothing, and keeps nothing of who was there", () => {
  const send = read("(new)/_login/use-send.ts");
  assert.match(send, /if \(asked === visit\.current\) then\?\.\(answer\);\s+else unheard\?\.\(answer\);/);
  assert.ok(send.indexOf("if (asked !== visit.current) return;") < send.indexOf('say("Reload'));
  assert.match(send, /useLayoutEffect\(\(\) => \(\) => void visit\.current\+\+, \[\]\)/);
  const page = read("(new)/_login/sign-in.tsx");
  const reset = page.slice(page.indexOf("  useLayoutEffect(\n    () => () => {".replaceAll("\n", page.includes("\r\n") ? "\r\n" : "\n")), page.indexOf("[setLeft, setHeld],"));
  for (const set of ["setStep", "setTyped", "setHeard", "setWrong", "setGone", "setDate", "setWho", "setLater", "setSent"]) assert.ok(reset.includes(`${set}(`), `${set} isn't in the reset`);
});
