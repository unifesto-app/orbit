// Whether this phone has left the first-open screen (src/app/welcome.tsx), saved as chatUsed.ts saves the chat's, and
// read as the app starts (src/app/+native-intent.ts), before anything draws.
import Storage from 'expo-sqlite/kv-store';

import { showsWelcome } from './welcome';

let left = false; // in memory too, so a failed write can't bring it back while the app is running

export function markWelcomed() {
  left = true;
  try {
    Storage.setItemSync('orbit.welcomed', '1');
  } catch {
    // Not saved this time: it may show once more another day.
  }
}

export function welcomeNow(url: string, pushed: boolean) {
  let keys: string[] | null = null;
  try {
    keys = Storage.getAllKeysSync();
  } catch {
    // Unreadable: straight to Home.
  }
  return showsWelcome({ url, pushed, keys, left });
}
