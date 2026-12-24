// Run with `pnpm --filter @orbit/web test`. Pins the nearest-city lookup behind "Use my location".
import assert from "node:assert/strict";
import { test } from "node:test";
import { allCities } from "@orbit/contract";
import { nearestCity, POINTS } from "./app/near.ts";

test("every city on the list has a point, and is its own nearest", () => {
  assert.deepEqual(Object.keys(POINTS).sort(), allCities.map((c) => c.name).sort());
  for (const [name, [lat, lng]] of Object.entries(POINTS)) assert.equal(nearestCity(lat, lng), name);
});

test("nearestCity: suburbs take their city, far off takes none", () => {
  assert.equal(nearestCity(17.44, 78.35), "Hyderabad"); // Gachibowli
  assert.equal(nearestCity(12.97, 77.75), "Bengaluru"); // Whitefield
  assert.equal(nearestCity(28.49, 77.09), "Gurugram"); // Cyber City
  assert.equal(nearestCity(26.9, 70.0), undefined); // the Thar, past Jaisalmer
  assert.equal(nearestCity(51.5, -0.12), undefined); // London
});
