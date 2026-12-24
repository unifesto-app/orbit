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
  assert.equal(nearestCity(28.495, 77.089), "Gurugram"); // Cyber City
  for (const [lat, lng] of [[28.524, 77.206], [28.549, 77.253], [28.604, 77.295], [28.529, 77.154], [28.592, 77.046]] as const)
    assert.equal(nearestCity(lat, lng), "Delhi"); // Saket, Nehru Place, Mayur Vihar, Vasant Kunj, Dwarka
  for (const [lat, lng] of [[19.187, 72.848], [19.205, 72.852], [19.231, 72.857], [19.25, 72.859], [19.172, 72.956]] as const)
    assert.equal(nearestCity(lat, lng), "Mumbai"); // Malad, Kandivali, Borivali, Dahisar, Mulund
  assert.equal(nearestCity(28.57, 77.325), "Noida"); // Sector 18
  assert.equal(nearestCity(28.627, 77.365), "Noida"); // Sector 62
  assert.equal(nearestCity(19.218, 72.978), "Thane"); // Thane West
  assert.equal(nearestCity(19.077, 72.999), "Navi Mumbai"); // Vashi
  assert.equal(nearestCity(26.9, 70.0), undefined); // the Thar, past Jaisalmer
  assert.equal(nearestCity(51.5, -0.12), undefined); // London
});
