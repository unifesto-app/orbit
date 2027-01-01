import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (f: string) => readFileSync(new URL(`./app/(home)/${f}`, import.meta.url), "utf8").replaceAll("\r\n", "\n"); // a Windows checkout's lines

// Home's scroll scene is switched on in four files. If one drifts, some window gets the week, the kinds or the ticket
// twice, or not at all.
test("the scroll scene runs under one condition everywhere", () => {
  const scene = /const SCENE = "([^"]+)"/.exec(read("live.tsx"))?.[1];
  assert.ok(scene);
  const phone = /const PHONE = "([^"]+)"/.exec(read("live.tsx"))?.[1];
  assert.ok(phone);
  const on = (f: string, when: string) => assert.ok(read(f).includes(`@supports (animation-timeline: scroll()) {\n  @media ${when} {`), `${f}: ${when}`);
  for (const f of ["hero.module.css", "week.module.css", "ticket.module.css"]) on(f, scene);
  for (const f of ["hero.module.css", "ticket.module.css"]) on(f, phone);
});

// Every "Get the app" goes to /#app: the new Home's ticket section.
test("/#app is on Home", () => {
  assert.match(readFileSync(new URL("./app/(new)/_home/ticket.tsx", import.meta.url), "utf8"), /<Section [^>]*\bid="app"/);
  assert.match(readFileSync(new URL("./app/(new)/page.tsx", import.meta.url), "utf8"), /<Ticket \/>/);
});
