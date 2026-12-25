import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (f: string) => readFileSync(new URL(`./app/(home)/${f}`, import.meta.url), "utf8");

// Home's scroll scene is switched on in four files. If one drifts, some window gets the week, the kinds or the ticket
// twice, or not at all.
test("the scroll scene runs under one condition everywhere", () => {
  const scene = /const SCENE = "([^"]+)"/.exec(read("live.tsx"))?.[1];
  assert.ok(scene);
  for (const f of ["hero.module.css", "week.module.css", "ticket.module.css"])
    assert.ok(read(f).includes(`@supports (animation-timeline: scroll()) {\n  @media ${scene} {`), f);
});
