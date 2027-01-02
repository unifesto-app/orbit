// The viewer's location, the place Home shows events near. Chosen in Location's panel (src/app/location.tsx) from
// the city list in @orbit/contract or the phone's position, the way the web's navbar picker works
// (web/src/app/location-button.tsx).
// Saved on the phone (owner, 15 Nov 2026: "save the location to the phone") and read back synchronously when the app
// starts, so Home never shows another place first. Unlike the web's cookie it needs no consent: it stays on the phone.
// A fresh install has none, and Home says so ("See what’s near you").
import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import { holdable } from './held';
import { locationStatusOf, type Place, placeName } from './home/layout';

const KEY = 'orbit.place';

// The place an earlier launch saved, if it still reads as one.
function saved(): Place | undefined {
  try {
    const p = JSON.parse(Storage.getItemSync(KEY) ?? 'null');
    return typeof p?.area === 'string' && typeof p.city === 'string' && Array.isArray(p.nearAreas) ? p : undefined;
  } catch {
    return undefined; // unreadable: as if none was saved
  }
}

const at = holdable(saved());

/** The pages keep the place they have until `letPlaceGo`, as what says it goes on to the new one: redrawing them all while
 * Location's panel goes back into its button froze it half way (the owner's iPhone, 2 Jan 2027). */
export const holdPlace = at.hold;
export const letPlaceGo = at.letGo;

export function setPlace(place: Place) {
  at.set(place);
  try {
    // Names only: the phone's position stays in memory (it's looked up again each launch, below).
    const { lat: _lat, lng: _lng, ...names } = place;
    Storage.setItemSync(KEY, JSON.stringify(names));
  } catch {
    // Not saved this time: Home still shows it until the app closes.
  }
}

// The chosen place; null until one is chosen. For what says it, and for picking another.
export function usePlace(): Place | null {
  return useSyncExternalStore(at.listen, at.now) ?? null;
}

/** The same, for a page that loads what's on there: it waits while the place is held. */
export function useSettledPlace(): Place | null {
  return useSyncExternalStore(at.listen, at.settled) ?? null;
}

/** It now, for what isn't drawn. */
export const placeNow = (): Place | null => at.now() ?? null;

// Location isn't allowed for Orbit (or, with `ask: false`, not allowed yet).
export class Blocked extends Error {}

const within = <T,>(ms: number, work: Promise<T>) =>
  Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);

/** The phone's own question, where it can still come up, and whether Orbit may look now. */
export async function askLocation(): Promise<boolean> {
  const Location = await import('expo-location');
  const now = await Location.getForegroundPermissionsAsync();
  return now.granted || (now.canAskAgain && (await Location.requestForegroundPermissionsAsync()).granted);
}

// The phone's position, named by the phone's own geocoder (Apple's or Google's: no key, no server), rounded to about
// 100 m first as on the web. A position from the last 10 minutes will do; a fresh one gets 10 seconds, so "Locating…"
// can't stick. `ask: false` never shows the permission prompt. expo-location loads only when asked, so Home still runs
// on a build made before it was added.
export async function locate({ ask = true } = {}) {
  const Location = await import('expo-location');
  if (!(ask ? await askLocation() : (await Location.getForegroundPermissionsAsync()).granted)) throw new Blocked();
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 600_000 })) ??
    (await within(10_000, Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })));
  const { latitude, longitude } = position.coords;
  const [address] = await Location.reverseGeocodeAsync({ latitude: +latitude.toFixed(3), longitude: +longitude.toFixed(3) });
  const name = address && placeName(address);
  if (!name) throw new Error('no place name');
  // The position rides along (rounded as above): the API's near is 25 km from it.
  return { ...name, lat: +latitude.toFixed(3), lng: +longitude.toFixed(3) };
}

// Where location stands for Orbit (locationStatusOf), read without ever showing the phone's prompt, so Orbit's own word
// (src/location/Finding.tsx, and src/app/allow.tsx from Account › Permissions) can come first. Loaded only when asked, as locate is.
export async function locationStatus() {
  const Location = await import('expo-location');
  return locationStatusOf(await Location.getForegroundPermissionsAsync());
}

// The quiet refresh (the web's, once a launch here instead of once a visit; owner, 15 Nov 2026: "add the quiet location
// refresh on launch"): if location is already allowed, look the phone up again, so a found place that went stale (an
// old neighbourhood, a move across town) doesn't stick. A city the viewer picked is left alone, nothing ever asks for
// permission, and any failure keeps the place as it was.
let refreshed = false;
const picked = () => at.now()?.source === 'pick'; // read fresh: it can change while the lookup runs
export async function refreshPlace() {
  if (refreshed || picked()) return;
  refreshed = true;
  try {
    const name = await locate({ ask: false });
    // A city picked while this ran wins.
    if (!picked()) setPlace({ ...name, source: 'gps', nearAreas: [] });
  } catch {
    // Not allowed, no fix or no name: keep what's there.
  }
}
