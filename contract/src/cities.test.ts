import assert from "node:assert/strict";
import { test } from "node:test";
import { allCities, otherNames, popularCities, searchCities } from "./cities.ts";

test("every popular city is in the list (find would throw otherwise), Hyderabad first, from across India", () => {
  assert.equal(popularCities.length, 12);
  assert.equal(popularCities[0]?.name, "Hyderabad");
  assert.ok(popularCities.every((c) => c && c.state));
  assert.ok(new Set(popularCities.map((c) => c.state)).size >= 8, "not one region's cities");
});

test("the list is A to Z with no duplicate city-state pairs", () => {
  const names = allCities.map((c) => c.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "en")));
  assert.equal(new Set(allCities.map((c) => `${c.name}|${c.state}`)).size, allCities.length);
});

test("search: names that start with the query come first, states match too", () => {
  assert.equal(searchCities("hyd")[0]?.name, "Hyderabad");
  assert.equal(searchCities("  WAR ")[0]?.name, "Warangal");
  const kerala = searchCities("kerala");
  assert.ok(kerala.length >= 5 && kerala.every((c) => c.state === "Kerala"));
  const pur = searchCities("pur").map((c) => c.name);
  assert.equal(pur[0], "Puri"); // "Puri" starts with "pur"; "Jaipur" only contains it
  assert.deepEqual(searchCities("   "), []);
  assert.deepEqual(searchCities("zzz"), []);
});

test("search: a city's other names find it, first", () => {
  for (const [typed, city] of Object.entries({
    Bangalore: "Bengaluru",
    Bombay: "Mumbai",
    Madras: "Chennai",
    Calcutta: "Kolkata",
    Mysore: "Mysuru",
    Vizag: "Visakhapatnam",
    Gurgaon: "Gurugram",
    Pondicherry: "Puducherry",
    Trivandrum: "Thiruvananthapuram",
    Allahabad: "Prayagraj",
    Aurangabad: "Chhatrapati Sambhajinagar",
    Cochin: "Kochi",
    Mangalore: "Mangaluru",
    Baroda: "Vadodara",
    Secunderabad: "Hyderabad",
    "New Delhi": "Delhi",
    Hubli: "Hubballi",
    Belgaum: "Belagavi",
  }))
    assert.equal(searchCities(typed)[0]?.name, city, typed);
});

test("every city with other names is in the list, and no other name is a listed city or given twice", () => {
  const listed = new Set(allCities.map((c) => c.name));
  const others = Object.values(otherNames).flat();
  assert.deepEqual(Object.keys(otherNames).filter((name) => !listed.has(name)), []);
  assert.deepEqual(others.filter((name) => listed.has(name)), []);
  assert.equal(new Set(others).size, others.length);
});

test("search: a city and its state, either way round, with or without a comma", () => {
  const names = (q: string) => searchCities(q).map((c) => c.name);
  for (const q of ["hyderabad telangana", "Hyderabad, Telangana", "telangana hyderabad", "secunderabad telangana"]) assert.deepEqual(names(q), ["Hyderabad"], q);
  assert.deepEqual(names("bangalore karnataka"), ["Bengaluru"]);
  assert.deepEqual(names("hyderabad kerala"), [], "every word has to match");
  assert.deepEqual(names("noida uttar pradesh"), ["Noida", "Greater Noida"]);
});

test("search: another name that starts with the query counts the same as the name", () => {
  const names = (q: string) => searchCities(q).map((c) => c.name);
  assert.deepEqual(names("cal"), ["Kolkata", "Kozhikode"]); // Calcutta, Calicut
  assert.deepEqual(names("bombay"), ["Mumbai", "Navi Mumbai"]); // "New Bombay" only contains it
  assert.deepEqual(names("mang"), ["Mangaluru"]); // matched by both names, listed once
});
