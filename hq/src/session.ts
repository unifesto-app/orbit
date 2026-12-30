// Who's signed in to Orbit HQ, against the Orbit API with the shared client (@orbit/mobile/api): host/src/session.ts,
// trimmed to what HQ needs. One Orbit account works in every app, but HQ keeps its own session: its own refresh token and
// device id.
// - The refresh token, the device id, the App Attest key id (proof.ts) and the account as last read all live in the
//   Keychain (expo-secure-store), readable after the first unlock and never copied to a backup or another phone. A build
//   from before the module keeps them in memory only, so a sign-in lasts until the app closes.
// - The account shows at once from what's kept (when it still reads as an account) and is read again from GET /me at
//   launch.
// - The Keychain outlives deleting the app; iOS's settings (NSUserDefaults) don't. An install without this app's mark is a
//   new one, so it starts signed out: the old session ends on the API too, and the account's details go from the phone.
//   The device id and App Attest key id stay.
// ponytail: the third copy of the session (app/, host/, hq/); move it into @orbit/mobile with an app-name parameter when
// one of them changes.
import { type ApiError, type Device, Me } from '@orbit/contract';
import { API_URL, makeApi } from '@orbit/mobile/api';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { useSyncExternalStore } from 'react';
import { Alert, Platform, Settings } from 'react-native';

import { careers } from './careers';
import { DOWNLOADS } from './download';
import { sessionIs } from './widgets/widgets';

let secure: typeof import('expo-secure-store') | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it
  secure = require('expo-secure-store');
} catch {
  secure = null;
}
const KEYCHAIN = secure ? { keychainAccessible: secure.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY } : {};
const REFRESH = 'orbit.refresh';
const DEVICE = 'orbit.device';
const ME = 'orbit.me';
const INSTALLED = 'orbit.installed'; // in iOS's settings, which go with the app
export const SEARCHES = 'orbit.searches'; // Search's Recent (search.ts), gone with the account on sign-out
export const PUSH_ASKED = 'orbit.pushAsked'; // this install had its one push ask (push.tsx); kept across sign-outs

// The Keychain, read once and then from memory; writes go one after another, in order, so a sign-out's delete never
// lands after the next sign-in's token. A read that fails (a launch before the first unlock) is signed out this time only.
const memory = new Map<string, string | null>();
let writes = Promise.resolve();
export const kept = {
  get(name: string): string | null {
    if (memory.has(name)) return memory.get(name)!;
    let v: string | null = null;
    try {
      v = secure?.getItem(name, KEYCHAIN) ?? null;
    } catch {
      return null; // not remembered, so the next read tries the Keychain again
    }
    memory.set(name, v);
    return v;
  },
  set(name: string, next: string | null) {
    memory.set(name, next);
    const store = secure;
    if (!store) return;
    writes = writes.then(() => (next ? store.setItemAsync(name, next, KEYCHAIN) : store.deleteItemAsync(name, KEYCHAIN))).catch(() => {});
  },
};

// Signed in (with the account), or signed out.
export type Session = { me: Me } | null;
let current: Session = null; // read once the install is checked, below
const listeners = new Set<() => void>();
function set(next: Session) {
  current = next;
  kept.set(ME, next ? JSON.stringify(next.me) : null);
  if (!next) {
    kept.set(SEARCHES, null);
    clearDownloads();
    careers.reset();
  }
  tellWidgets();
  for (const on of listeners) on();
}
// The home and lock screens' widgets: cleared when signed out or without staff access. It never throws.
const tellWidgets = () => sessionIs(current && { id: current.me.id, staff: current.me.staff });
function readKept(): Session {
  const me = kept.get(ME);
  if (!me || !kept.get(REFRESH)) return null;
  try {
    const parsed = Me.safeParse(JSON.parse(me));
    return parsed.success ? { me: parsed.data } : null;
  } catch {
    return null;
  }
}

export const api = makeApi({
  base: API_URL,
  fetch,
  refreshToken: { get: () => kept.get(REFRESH), set: (t) => kept.set(REFRESH, t) },
  // "hq-ios/1.0.0": staff at work, read as Galaxy and kept out of the people's counts in Analytics.
  client: `hq-${Platform.OS}/${Constants.expoConfig?.version ?? '0.0.0'}`,
  phone: async () => (Platform.OS === 'android' ? Application.getAndroidId() : Application.getIosIdForVendorAsync()), // ownBy across the Orbit apps
  onEnded: (why: ApiError) => {
    set(null);
    if (why.error === 'suspended') Alert.alert('Signed out', why.message);
  },
});

if (Platform.OS === 'ios' && Settings.get(INSTALLED) !== 1) {
  if (kept.get(REFRESH)) api.signOut(); // the API hears with the old token; the Keychain's copy goes
  kept.set(ME, null);
  kept.set(SEARCHES, null);
  kept.set(PUSH_ASKED, null); // a new install asks once again
  Settings.set({ [INSTALLED]: 1 });
}
current = readKept();
tellWidgets();
if (!current) clearDownloads(); // signed out at launch without a sign-out here (the account no longer reads): its PDFs go

export function useSession(): Session {
  return useSyncExternalStore(
    (on) => {
      listeners.add(on);
      return () => listeners.delete(on);
    },
    () => current,
  );
}

// This phone, as the API knows it: the id it gave this app's first sign-in, kept across sign-outs, so a later phone code
// doesn't ask "Is this you?" again. Named for the app, so Sign-in and security lists "HQ · iPhone"; Analytics leaves
// "HQ · …" sessions out of people's sign-ins, as Galaxy's.
export function thisDevice(): Device {
  const id = kept.get(DEVICE);
  const phone = Constants.deviceName?.trim() || (Platform.OS === 'ios' ? 'iPhone' : 'Android phone');
  return { ...(id && { id }), name: `HQ · ${phone}`.slice(0, 100), client: 'app' };
}

type Done = { access: string; refresh: string; expiresIn: number; device: string; me: Me };
// Keep the device id and the tokens: before a request made as the new account (Sign in's email to add), so a kill in
// between leaves no session the phone forgot.
export function startSignIn(done: Done) {
  kept.set(DEVICE, done.device);
  api.start(done);
}

// The sign-in's last step: show the account. `started`: startSignIn already ran, and the tokens may have renewed since,
// so starting again would put back a spent refresh token.
export function signIn(done: Done, started = false) {
  if (!started) startSignIn(done);
  set({ me: done.me });
}

// The account as the API has it now (staff access given or taken away elsewhere). At launch and after signing in.
export async function refreshMe() {
  if (!current) return;
  const r = await api.authed<Me>('GET', '/me');
  if (r.ok && current && current.me.id === r.data.id) set({ me: r.data });
}

export function signOut() {
  if (current) api.signOut();
  set(null);
}

// The PDFs opened while signed in (files.ts) go with the account, on every sign-out: best effort, never in its way.
// Dispatched in the same tick as the sign-out, and the file system runs its calls in order, so a later account's
// download (which awaits mkdir first) never loses its file to this: keep it off the Keychain's `writes` chain.
// Required here, not imported: a build from before the module would fail at launch, as with expo-secure-store above.
function clearDownloads() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional, as above
    const fs: typeof import('expo-file-system/legacy') = require('expo-file-system/legacy');
    if (fs.cacheDirectory) fs.deleteAsync(`${fs.cacheDirectory}${DOWNLOADS}`, { idempotent: true }).catch(() => {});
  } catch {
    // no file system in this build: nothing was downloaded
  }
}
