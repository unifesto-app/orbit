// What Location says and picks (APP55), pure so cities.test.ts runs it on Node. The cities are contract/src/cities.ts's.
import type { City, Discover } from '@orbit/contract';

import type { Place } from '../home/layout.ts';

/** A city picked, as the place Home shows. Never the same name twice: Delhi is in Delhi. */
export const placeOf = ({ name, state }: City): Place => ({ area: name, city: state === name ? '' : state, state, source: 'pick', nearAreas: [] });

/** The place as the panel says it: "Gachibowli" over "Hyderabad, Telangana". */
export function sayPlace(p: Place): { big: string; small: string } {
  const rest = [p.city, p.state].filter((name, i, all) => name && name !== p.area && all.indexOf(name) === i);
  return { big: p.area, small: rest.join(', ') };
}

/** Whether that city is the one picked. Older saved places have no state. */
export const isPicked = (p: Place | null, c: City) => p?.source === 'pick' && p.area === c.name && (p.state ?? p.city) === c.state;

/** What's on where, from Home's list. Null when it isn't known: an API from before it, an old answer, or no signal. */
export type WhatsOn = Required<Pick<Discover, 'cities' | 'areas'>> | null;
export const whatsOnOf = (d: Pick<Discover, 'cities' | 'areas'>): WhatsOn => (d.cities && d.areas ? { cities: d.cities, areas: d.areas } : null);

/** How many events a city has: 0 for none, undefined when nobody knows. A host may have written its name another way. */
export function eventsIn(on: WhatsOn, city: string): number | undefined {
  if (!on) return undefined;
  const name = city.toLowerCase();
  return Object.entries(on.cities).reduce((n, [its, count]) => (its.toLowerCase() === name ? n + count : n), 0);
}
export const eventsWords = (n: number | undefined) => (n ? `${n} ${n === 1 ? 'event' : 'events'}` : undefined);

/** A city as a screen reader says it: "Hyderabad, Telangana, 15 events". */
export const cityLabel = (c: City, n?: number) => [c.name, c.state, eventsWords(n)].filter(Boolean).join(', ');

/** How wide the panel is in a window: a phone's width and no wider on an open Duo, then a column beside a tablet's tabs. */
export const panelWidth = (window: number) => (window < 500 ? window - 24 : window < 700 ? 440 : window < 1000 ? 480 : 624);
