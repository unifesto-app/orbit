import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The web's four fonts (plan F55): Inverter, DM Sans, Resolution, Sacramento. Plus Jakarta Sans is out (J2, 17 Dec 2026).
test("nothing under web/src names Jakarta", () => {
  const root = fileURLToPath(new URL(".", import.meta.url));
  const self = fileURLToPath(import.meta.url);
  const named = (readdirSync(root, { recursive: true }) as string[])
    .map((f) => join(root, f))
    .filter((f) => f !== self && /\.(tsx?|css|md|json)$/.test(f) && statSync(f).isFile() && /jakarta/i.test(readFileSync(f, "utf8")));
  assert.deepEqual(named, []);
});
