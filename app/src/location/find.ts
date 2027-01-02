// Every city by its letter, which one the place is in, and what typing finds (APP55 S22). Pure, so find.test.ts runs it on
// Node. The list, the other names and the match of a city's own are contract/src/cities.ts's.
import { allCities, type City, otherNames, searchCities } from '@orbit/contract';

import type { Place } from '../home/layout.ts';
import type { WhatsOn } from './cities.ts';

/** Every city under its first letter, A to Z. */
export const lettered: readonly { letter: string; cities: readonly City[] }[] = [...allCities.reduce((m, c) => m.set(c.name[0]!, [...(m.get(c.name[0]!) ?? []), c]), new Map<string, City[]>())].map(([letter, cities]) => ({ letter, cities }));
export const letters: readonly string[] = lettered.map((l) => l.letter);

const low = (s: string) => s.toLowerCase();
const named = (name: string) => allCities.find((c) => low(c.name) === low(name)) ?? allCities.find((c) => otherNames[c.name]?.some((o) => low(o) === low(name)));

/** The city a place is in, if it's one of ours: the one picked, or a found place's own, by any of its names. */
export function cityOf(p: Place | null): City | undefined {
  if (!p) return undefined;
  return p.source === 'pick' ? allCities.find((c) => c.name === p.area) : (named(p.city) ?? named(p.area));
}

// One letter more, one less or another, and it's the same name at a glance: Kannur and Kanpur. Under another letter it
// isn't, as Jaipur and Raipur never stand side by side.
function oneApart(a: string, b: string): boolean {
  if (a === b || a[0] !== b[0] || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
}
/** The cities whose names look like another's, which say their state too. */
export const lookAlikes: ReadonlySet<string> = new Set(allCities.filter((c) => allCities.some((o) => oneApart(c.name, o.name))).map((c) => c.name));

/** A city that typing finds. `also`: the other name or the area it was found by. `name` and `state` are where in each the
 * typed letters are, from and to, if they're there. */
export type Hit = { city: City; also?: string; name?: readonly [number, number]; state?: readonly [number, number] };
const MOST = 50;

const where = (text: string, words: readonly string[]): readonly [number, number] | undefined => {
  for (const w of words) {
    const i = low(text).indexOf(w);
    if (i >= 0) return [i, i + w.length];
  }
  return undefined;
};

/** What's typed, as cities: by their own name, by an area Orbit has something in, by another name or by their state. The
 * ones whose name starts with it come first. */
export function findCities(query: string, on: WhatsOn): Hit[] {
  const words = low(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return [];
  const byName = searchCities(query).map((city): Hit => {
    const name = where(city.name, words);
    const other = name ? undefined : otherNames[city.name]?.find((o) => words.some((w) => low(o).includes(w)));
    const state = where(city.state, words);
    return { city, ...(name && { name }), ...(other && { also: other }), ...(state && { state }) };
  });
  const starts = (h: Hit) => words.some((w) => [h.city.name, ...(otherNames[h.city.name] ?? [])].some((n) => low(n).startsWith(w)));
  const first = byName.filter(starts);
  const has = new Set(byName.map((h) => h.city.name));
  // An area is found from the start of one of its words, or "a" would find them all. Its city has to be one of ours by its
  // own name, as that's what the place is then.
  const byArea = Object.entries(on?.areas ?? {}).flatMap(([area, cities]) =>
    cities.flatMap((name): Hit[] => {
      const city = allCities.find((c) => low(c.name) === low(name));
      if (!city || has.has(city.name)) return [];
      const parts = low(area).split(/[\s,]+/);
      const inArea = (w: string) => parts.some((p) => p.startsWith(w));
      if (!words.some(inArea) || !words.every((w) => inArea(w) || low(city.name).includes(w) || low(city.state).includes(w))) return [];
      has.add(city.name);
      return [{ city, also: area }];
    }),
  );
  return [...first, ...byArea, ...byName.filter((h) => !starts(h))].slice(0, MOST);
}
