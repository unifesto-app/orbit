// Which versions of the app still work, and the newest in the store (GET /public/app-versions): asked at launch and when
// the app comes back to the front, at most once every ten minutes. The last answer is kept on the phone, so a gate
// stands with no signal too; no answer at all never blocks anyone.
import { AppVersions, olderVersion } from '@orbit/contract';
import Constants from 'expo-constants';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { showNote } from './note';
import { openLink } from './openLink';
import { api } from './session';

const KEY = 'orbit.versions';
const TOLD = 'orbit.toldVersion'; // the newest version this phone has been told about
const EVERY = 10 * 60_000;
const os = Platform.OS === 'ios' ? 'ios' : 'android';
export const VERSION = Constants.expoConfig?.version ?? '';

function kept(): AppVersions | null {
  try {
    return AppVersions.safeParse(JSON.parse(Storage.getItemSync(KEY) ?? 'null')).data ?? null;
  } catch {
    return null;
  }
}
let versions = kept();
let asked = 0;
const listeners = new Set<() => void>();

// The Orbit app's page in this phone's own store. Not heyorbit.in/app, which opens the app itself.
export const openStore = () => openLink(os === 'ios' ? 'https://apps.apple.com/in/app/id6834901997' : 'https://play.google.com/store/apps/details?id=in.heyorbit.app');

async function refresh() {
  if (Date.now() - asked < EVERY) return;
  asked = Date.now();
  const r = await api.call<unknown>('GET', '/public/app-versions');
  const read = r.ok ? AppVersions.safeParse(r.data).data : null;
  if (!read) {
    asked = 0; // no signal at launch: the next return to the front asks again
    return;
  }
  versions = read;
  listeners.forEach((fn) => fn());
  try {
    Storage.setItemSync(KEY, JSON.stringify(read));
  } catch {
    // Not kept this time.
  }
}
AppState.addEventListener('change', (s) => s === 'active' && listeners.size > 0 && void refresh());

function subscribe(fn: () => void) {
  listeners.add(fn);
  void refresh();
  return () => void listeners.delete(fn);
}
export const useMinVersion = () => useSyncExternalStore(subscribe, () => versions)?.[os].min;

/** A newer version that isn't needed: said once, when `ready` (the splash gone and no gate up), and it goes by itself. */
export function useNewVersion(ready: boolean) {
  const latest = useSyncExternalStore(subscribe, () => versions)?.[os].latest;
  useEffect(() => {
    if (!ready || !latest || !olderVersion(VERSION, latest)) return;
    try {
      if (Storage.getItemSync(TOLD) === latest) return;
      Storage.setItemSync(TOLD, latest);
    } catch {
      return; // can't remember it was said, so not said
    }
    showNote({ text: 'A new version of Orbit is out', action: { label: 'Update', run: openStore }, ms: 6000 });
  }, [ready, latest]);
}
