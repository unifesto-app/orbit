import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { domainMove, isOurs, OURS, slugOf } from "./domain.ts";

test("a host's domain opens its page and nothing else of Orbit's", () => {
  const go = (path: string, search = "") => domainMove("WWW.myclub.com:443", "punchline-ab12", path, search);
  assert.equal(go("/"), "https://www.myclub.com/h/punchline-ab12");
  assert.equal(go("/h/punchline-ab12"), null);
  assert.equal(go("/_next/static/x.js"), null);
  assert.equal(go("/icon.svg"), null);
  for (const p of ["/login", "/account", "/event/x/book", "/t/Ab3", "/h/another-host", "/h/punchline-ab12/x", "/explore"]) assert.equal(go(p), `https://heyorbit.in${p}`, p);
  assert.equal(go("/login", "?next=%2Fh%2Fpunchline-ab12"), "https://heyorbit.in/login?next=%2Fh%2Fpunchline-ab12");
  assert.equal(go("//evil.example/x"), "https://heyorbit.in//evil.example/x"); // still on Orbit's own site
  assert.equal(domainMove("www.nobody.com", null, "/"), "https://heyorbit.in/");
});

test("Orbit's own names never count as a host's domain, and lookalikes do", () => {
  for (const h of ["heyorbit.in", "www.heyorbit.in", "HEYORBIT.in:443", "localhost:3000", "orbit-web:3000", "127.0.0.1:3110"]) assert.equal(isOurs(h), true, h);
  // Next reads the matcher as ^value$: the same answers from that, or a lookalike gets the whole site.
  const next = new RegExp(`^${OURS}$`);
  for (const h of ["www.myclub.com", "heyorbit.in.evil.com", "heyorbit.info", "xheyorbit.in", "www.localhostel.com", "www.orbit-webinars.com", "notlocalhost", "1.2.3.4.evil.com"]) {
    assert.equal(isOurs(h), false, h);
    assert.equal(next.test(h), false, h);
  }
  for (const h of ["heyorbit.in", "www.heyorbit.in", "localhost", "orbit-web", "192.168.1.145", "mac.local"]) assert.equal(next.test(h), true, h);
});

test("proxy.ts's matcher leaves out the same names", () => {
  const src = readFileSync(new URL("./proxy.ts", import.meta.url), "utf8");
  assert.ok(src.includes(`missing: [{ type: "host", value: ${JSON.stringify(OURS)} }]`));
});

test("whose a domain is: asked once a minute, and an API that doesn't answer changes nothing", async () => {
  const real = globalThis.fetch;
  let asked = 0, answer: () => Response = () => Response.json({ slug: "a" });
  globalThis.fetch = (async () => (asked++, answer())) as typeof fetch;
  try {
    assert.equal(await slugOf("www.One.com:443", "http://api", 0), "a");
    assert.equal(await slugOf("www.one.com", "http://api", 59_000), "a");
    assert.equal(asked, 1);
    answer = () => new Response("", { status: 500 });
    assert.equal(await slugOf("www.one.com", "http://api", 61_000), "a");
    answer = () => Response.json({}, { status: 404 });
    assert.equal(await slugOf("www.one.com", "http://api", 62_000), null);
  } finally {
    globalThis.fetch = real;
  }
});
