import assert from "node:assert/strict";
import { test } from "node:test";
import { answerOf } from "./home.ts";
import { askTarget, dropKey, dropsKey, keyFor } from "./key.ts";

const no = (status: number, error: string) => ({ ok: false as const, status, error: { error, message: "From the API." } });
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

test("askTarget: host, event or all, amount", () => {
  assert.equal(askTarget("h1", undefined, 50_000), "ask:h1:all:50000");
  assert.equal(askTarget("h1", "e1", 50_000), "ask:h1:e1:50000");
});

test("dropsKey: asked or keyUsed drops it; a refusal, a failure or no answer keeps it", () => {
  assert.equal(dropsKey(answerOf("request", { ok: true, data: {} })), true);
  assert.equal(dropsKey(answerOf("request", no(409, "keyUsed"))), true);
  for (const [s, e] of [[500, "server"], [0, "offline"], [409, "weekly"], [409, "askOpen"], [409, "agreementNeeded"]] as const)
    assert.equal(dropsKey(answerOf("request", no(s, e))), false, e);
  assert.equal(dropsKey({ state: "failed", line: "Couldn't request. Try again." }), false); // a thrown action
});

test("keyFor: kept in sessionStorage by target till dropped; a new one after", () => {
  const s = store();
  use(s);
  const t = askTarget("h1", "e1", 50_000);
  const a = keyFor(t);
  assert.equal(s.m.get(`orbit.key.${t}`), a);
  assert.equal(keyFor(t), a); // a press after a lost answer, or the page left and come back to
  assert.notEqual(keyFor(askTarget("h1", "e1", 30_000)), a);
  dropKey(t);
  assert.equal(s.m.has(`orbit.key.${t}`), false);
  assert.notEqual(keyFor(t), a);
});

test("keyFor: a stored value that isn't a uuid is replaced by a new one, kept", () => {
  const s = store();
  use(s);
  const t = askTarget("h2", undefined, 100);
  for (const bad of ["", "not-a-key", "11111111-1111-1111-1111-111111111111"]) {
    s.m.set(`orbit.key.${t}`, bad);
    const a = keyFor(t);
    assert.match(a, /^[0-9a-f-]{36}$/);
    assert.notEqual(a, bad);
    assert.equal(s.m.get(`orbit.key.${t}`), a);
    assert.equal(keyFor(t), a);
    dropKey(t);
  }
});

test("keyFor: storage that throws (private mode, quota) or isn't there falls back to memory", () => {
  for (const s of [store(true), undefined]) {
    use(s);
    const a = keyFor("ask:h9:all:100");
    assert.equal(keyFor("ask:h9:all:100"), a);
    dropKey("ask:h9:all:100");
    assert.notEqual(keyFor("ask:h9:all:100"), a);
    dropKey("ask:h9:all:100");
  }
});
