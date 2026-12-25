import assert from "node:assert/strict";
import { test } from "node:test";
import { dropKey, keyFor, keyTarget } from "./key.ts";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const store = (fail = false) => {
  const m = new Map<string, string>();
  const no = () => {
    if (fail) throw new Error("QuotaExceededError");
  };
  return {
    m,
    getItem: (k: string) => (no(), m.get(k) ?? null),
    setItem: (k: string, v: string) => (no(), void m.set(k, v)),
    removeItem: (k: string) => (no(), void m.delete(k)),
  };
};
const use = (s: unknown) => Object.defineProperty(globalThis, "sessionStorage", { value: s, configurable: true, writable: true });

test("keyTarget: a refund by its payment and what was left, a payout by its event or host, paise and what was left", () => {
  assert.equal(keyTarget("refund", form({ id: "p1", rupees: "500", left: "90000" })), "refund:p1:90000");
  assert.equal(keyTarget("refund", form({ id: "p1", rupees: "300", left: "90000" })), "refund:p1:90000");
  assert.equal(keyTarget("refund", form({ id: "p1", rupees: "500", left: "40000" })), "refund:p1:40000"); // read again after one landed
  assert.equal(keyTarget("payout", form({ eventId: "e1", rupees: "499.5", left: "90000" })), "payout:e1:49950:90000");
  assert.equal(keyTarget("payout", form({ eventId: "e1", rupees: "499.50", left: "90000" })), "payout:e1:49950:90000");
  assert.equal(keyTarget("payout", form({ eventId: "e1", rupees: "499.50", left: "40050" })), "payout:e1:49950:40050");
  assert.equal(keyTarget("payout", form({ hostId: "h1", rupees: " 250 ", left: "25000" })), "payout:h1:25000:25000");
  assert.equal(keyTarget("payout", form({ hostId: "h1", rupees: "abc", left: "25000" })), "payout:h1:0:25000");
});

test("keyFor: kept in sessionStorage by target till dropped; a new one after", () => {
  const s = store();
  use(s);
  const a = keyFor("refund:p1");
  assert.match(a, /^[0-9a-f-]{36}$/);
  assert.equal(s.m.get("orbit.key.refund:p1"), a);
  assert.equal(keyFor("refund:p1"), a); // a press after a lost answer, or the page left and come back to
  const b = keyFor("payout:e1:50000");
  assert.notEqual(b, a);
  assert.notEqual(keyFor("payout:e1:30000"), b);
  dropKey("refund:p1");
  assert.equal(s.m.has("orbit.key.refund:p1"), false);
  assert.notEqual(keyFor("refund:p1"), a);
  assert.equal(keyFor("payout:e1:50000"), b);
});

test("keyFor: a stored value that isn't a uuid is replaced by a new one, kept", () => {
  const s = store();
  use(s);
  for (const bad of ["", "not-a-key", "11111111-1111-1111-1111-111111111111"]) {
    s.m.set("orbit.key.refund:p2", bad);
    const a = keyFor("refund:p2");
    assert.match(a, /^[0-9a-f-]{36}$/);
    assert.notEqual(a, bad);
    assert.equal(s.m.get("orbit.key.refund:p2"), a);
    assert.equal(keyFor("refund:p2"), a);
    dropKey("refund:p2");
  }
});

test("keyFor: storage that throws (private mode, quota) or isn't there falls back to memory", () => {
  for (const s of [store(true), undefined]) {
    use(s);
    const a = keyFor("payout:h9:100");
    assert.equal(keyFor("payout:h9:100"), a);
    dropKey("payout:h9:100");
    assert.notEqual(keyFor("payout:h9:100"), a);
    dropKey("payout:h9:100");
  }
});
