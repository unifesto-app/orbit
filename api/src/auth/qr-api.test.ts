import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { testApp } from "../testkit.ts";
import { legalAcceptances, sessions, users } from "../db/schema.ts";

// Signing a browser in by QR (qr.ts).
let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const web = { name: "heyorbit.in · Chrome on macOS", client: "web" as const };
let n = 0;
const join = async (client: "app" | "web" = "app") => {
  const p = `7${String(4_000_000 + ++n * 13).padStart(9, "0")}`;
  const device = { name: "iPhone", client };
  t.tick(30_000);
  await t.call("POST", "/auth/code", { to: p });
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  assert.equal(s.body.step, "signedIn");
  return { access: s.body.access as string, id: s.body.me.id as string };
};
const start = async () => (await t.call("POST", "/auth/qr", { browser: "Chrome", os: "macOS" })).body as { scan: string; poll: string };
const claim = async (poll: string, device: object = web) => (await t.call("POST", "/auth/qr/claim", { poll, device })).body;
const look = (scan: string, access: string) => t.call("POST", "/me/qr/look", { scan }, access);
const answer = (scan: string, yes: boolean, access: string) => t.call("POST", "/me/qr/answer", { scan, yes }, access);

test("scan, yes: the browser is signed in once, as a web session that isn't fresh", async () => {
  const a = await join();
  const q = await start();
  assert.equal((await claim(q.poll)).step, "waiting");
  assert.deepEqual((await look(q.scan, a.access)).body, { name: "Chrome on macOS" });
  assert.equal((await claim(q.poll)).step, "scanned");
  assert.equal((await answer(q.scan, true, a.access)).status, 204);
  const got = await claim(q.poll, { name: "Your prize", client: "app" }); // calls itself the app: still a web session
  assert.equal(got.step, "signedIn");
  assert.equal(got.me.id, a.id);
  const sec = (await t.call("GET", "/me/security", undefined, got.access)).body;
  assert.equal(sec.fresh, false);
  const here = sec.devices.find((d: { current: boolean }) => d.current);
  assert.deepEqual([here.client, here.name], ["web", "heyorbit.in · Chrome on macOS"]);
  assert.equal((await t.call("PUT", "/me/phone", { to: "7999999999", code: "123456" }, got.access)).body.error, "needsFresh");
  assert.equal((await claim(q.poll)).step, "over");
  assert.equal((await answer(q.scan, true, a.access)).status, 404);
});

test("two claims at once: one signs in", async () => {
  const a = await join();
  const q = await start();
  await answer(q.scan, true, a.access);
  const both = await Promise.all([claim(q.poll), claim(q.poll)]);
  assert.deepEqual(both.map((b) => b.step).sort(), ["over", "signedIn"]);
});

test("no is no, and can't be changed to yes", async () => {
  const a = await join();
  const q = await start();
  assert.equal((await answer(q.scan, false, a.access)).status, 204);
  assert.equal((await answer(q.scan, true, a.access)).status, 404);
  assert.equal((await claim(q.poll)).step, "no");
});

test("only the account that scanned first can answer", async () => {
  const [a, b] = [await join(), await join()];
  const q = await start();
  assert.equal((await look(q.scan, a.access)).status, 200);
  assert.equal((await look(q.scan, b.access)).status, 404);
  assert.equal((await answer(q.scan, true, b.access)).status, 404);
  assert.equal((await claim(q.poll)).step, "scanned");
});

test("a browser can't let in a browser, and signed out nobody can", async () => {
  const w = await join("web");
  const q = await start();
  assert.equal((await look(q.scan, w.access)).status, 404);
  assert.equal((await answer(q.scan, true, w.access)).status, 404);
  assert.equal((await t.call("POST", "/me/qr/answer", { scan: q.scan, yes: true })).status, 401);
  assert.equal((await claim(q.poll)).step, "waiting");
});

test("what the code shows can't fetch the sign-in, and it runs out in 2 minutes", async () => {
  const a = await join();
  const q = await start();
  assert.equal((await claim(q.scan)).step, "over");
  t.tick(2 * 60_000 + 1);
  assert.equal((await look(q.scan, a.access)).status, 404);
  assert.equal((await claim(q.poll)).step, "over");
});

test("the phone signed out, or suspended, before the browser asked: no sign-in", async () => {
  const [a, b] = [await join(), await join()];
  const [q, r] = [await start(), await start()];
  await answer(q.scan, true, a.access);
  await t.db.update(sessions).set({ endedAt: new Date() }).where(eq(sessions.userId, a.id));
  assert.equal((await claim(q.poll)).step, "over");
  await answer(r.scan, true, b.access);
  await t.db.update(users).set({ suspendedAt: new Date(0) }).where(eq(users.id, b.id));
  assert.equal((await claim(r.poll)).error, "suspended");
});

test("an account with a step left can't let a browser in: it would come out fresh, its own number on the account", async () => {
  const noPhone = async (id: string) => void (await t.db.update(users).set({ phone: null }).where(eq(users.id, id)));
  const noTerms = async (id: string) => void (await t.db.delete(legalAcceptances).where(eq(legalAcceptances.userId, id)));
  for (const lose of [noPhone, noTerms]) {
    const [a, b] = [await join(), await join()];
    const [q, r] = [await start(), await start()];
    await lose(a.id);
    assert.equal((await look(q.scan, a.access)).body.error, "unfinished");
    assert.equal((await answer(q.scan, true, a.access)).status, 404);
    assert.equal((await claim(q.poll)).step, "waiting");
    await answer(r.scan, true, b.access); // said yes, then lost it
    await lose(b.id);
    assert.deepEqual(await claim(r.poll), { step: "over" });
  }
});

test("what the phone shows is never the asker's own words; a yes in the last second still counts", async () => {
  assert.equal((await t.call("POST", "/auth/qr", { browser: "Orbit, to claim your prize" })).status, 400);
  const a = await join();
  const q = (await t.call("POST", "/auth/qr", {})).body;
  assert.deepEqual((await look(q.scan, a.access)).body, { name: "a browser" });
  t.tick(2 * 60_000 - 500);
  assert.equal((await answer(q.scan, true, a.access)).status, 204);
  t.tick(2_000);
  assert.equal((await claim(q.poll)).step, "signedIn");
});
