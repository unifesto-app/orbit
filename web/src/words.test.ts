import assert from "node:assert/strict";
import { test } from "node:test";
import { codeTo, curly, payingAt, payingNote, said, twoLines } from "./app/words.ts";

// "Your payment is being confirmed" is said only soon after Booking or the Door said so, and only of that page.
test("a payment's note names its page, for half an hour", () => {
  const at = Date.parse("2027-01-02T12:00:00.000Z"), path = "/event/late-laughs/book";
  assert.equal(payingAt(payingNote(path, at), at + 29 * 60_000), path);
  assert.equal(payingAt(payingNote(path, at), at + 30 * 60_000), null);
  for (const bad of [null, "", path, `${at}`, `${at} https://evil.example`]) assert.equal(payingAt(bad, at), null, String(bad));
});

// "Confirm it's you" before Delete: the code goes only to the account's own number or email, and a held delete tries
// the email once, so it can't loop.
test("codeTo picks where the Delete check's code goes", () => {
  const phone = "+919876543210";
  const email = "a@example.test";
  const cases: [Parameters<typeof codeTo>, string | null][] = [
    [["needsFresh", undefined, phone, email], phone],
    [["needsFresh", undefined, null, email], email],
    [["held", undefined, phone, email], email],
    [["held", phone, phone, email], email],
    [["held", email, phone, email], null], // the email didn't lift it: an email added since the new phone
    [["held", phone, phone, null], null], // no email: the API's words stand
    [["blocked", undefined, phone, email], null],
    [[undefined, undefined, phone, email], null],
  ];
  for (const [given, want] of cases) assert.equal(codeTo(...given), want, JSON.stringify(given));
});

// The API's lines with straight apostrophes read with curly ones; double quotes stay.
test("curly turns straight apostrophes", () => {
  assert.equal(curly("Requests to host, to be verified, or to own a host, that weren't approved"), "Requests to host, to be verified, or to own a host, that weren’t approved");
  assert.equal(curly("Sessions"), "Sessions");
  assert.equal(curly("Papers you signed, since they're a record you didn't sign"), "Papers you signed, since they’re a record you didn’t sign");
  assert.equal(curly('Say "yes"'), 'Say "yes"');
});

// Sign-in's error line (W40): the first sentence bold, the rest quiet, as the messages are sent today.
test("twoLines splits a message at its first sentence", () => {
  const cases: [string, [string, string]][] = [
    ["That code isn't right. Check the latest message, or send a new code.", ["That code isn't right.", "Check the latest message, or send a new code."]],
    ["That code has expired. Send a new one.", ["That code has expired.", "Send a new one."]],
    ["Too many tries. Wait 15 minutes, then send a new code.", ["Too many tries.", "Wait 15 minutes, then send a new code."]],
    ["That took too long. Start signing in again.", ["That took too long.", "Start signing in again."]],
    ["Can’t reach Orbit right now. Check your connection and try again.", ["Can’t reach Orbit right now.", "Check your connection and try again."]],
    ["Can't reach Orbit right now. Try again in a minute.", ["Can't reach Orbit right now.", "Try again in a minute."]],
    ["This question timed out. Choose Not now to go on.", ["This question timed out.", "Choose Not now to go on."]],
    ["Something went wrong.", ["Something went wrong.", ""]],
    ["No full stop at all", ["No full stop at all", ""]],
    ["Too many tries. Wait a minute. Then send a new code.", ["Too many tries.", "Wait a minute. Then send a new code."]],
    ["Is that right? Check it!", ["Is that right?", "Check it!"]],
    ["Orbit takes Indian (+91) numbers only. Try another.", ["Orbit takes Indian (+91) numbers only.", "Try another."]],
    ["Orbit takes Indian (+91) numbers only.", ["Orbit takes Indian (+91) numbers only.", ""]],
    ["It goes on 15 January 2027.", ["It goes on 15 January 2027.", ""]],
    ["That code\nisn't right. Send a new one.", ["That code\nisn't right.", "Send a new one."]],
    ["Too many tries.\nWait a minute.", ["Too many tries.", "Wait a minute."]],
  ];
  for (const [message, want] of cases) assert.deepEqual(twoLines(message), want, message);
  // as Alert draws it: curly first
  assert.deepEqual(twoLines(curly("That code isn't right. Check the latest message, or send a new code.")), [
    "That code isn’t right.",
    "Check the latest message, or send a new code.",
  ]);
});

// What Alert draws: a suspension's reason is staff-typed (api/src/http.ts suspended()), kept whole and as sent.
test("said keeps a suspension's reason as sent", () => {
  const why = "Spam. User's request.";
  assert.deepEqual(said(`Your account is suspended until 15 Jan: ${why}`), ["Your account is suspended until 15 Jan.", why]);
  assert.deepEqual(said("Your account is suspended until 15 Jan."), ["Your account is suspended until 15 Jan.", ""]);
  assert.deepEqual(said(`Your account is closed: ${why}`), ["Your account is closed.", why]);
  assert.deepEqual(said("Your account is closed."), ["Your account is closed.", ""]);
  assert.deepEqual(said("That code isn't right. Check the latest message, or send a new code."), [
    "That code isn’t right.",
    "Check the latest message, or send a new code.",
  ]);
});
