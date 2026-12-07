// Push for Orbit HQ (build plan PR 18): host/src/push.tsx trimmed, with app "hq". The API pushes every staff notice to
// each device a person registered for "hq" (data `{ id, opens: null }`; on iOS the badge is their unread HQ inbox).
// On a build made before the module, everything here does nothing and the inbox still fills.
// - The ask: no line of Orbit's, just the phone's own prompt, once per install, when someone with staff access is
//   signed in and unlocked and the prompt can still come up. Account's Notifications row asks later, or opens Settings.
// - The device token, read once push is allowed: at launch, after the ask, and whenever it rolls; sent to the API
//   (PUT /me/push-device) once per account and token a launch. Signing out sends nothing: the device row goes with the
//   session on the API.
// - A tap on a push (or the one that launched the app) marks its inbox item read and opens Notifications, held while
//   signed out, locked or on Delete account, and dropped for an account without staff access. The app icon's
//   number is the Notifications screen's unread count (setBadge). Android also needs google-services.json (app.config.ts).
import { requireOptionalNativeModule } from 'expo';
import { type Href, router, usePathname } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { type PushStatus, pushId, shouldAsk } from './pushState';
import { api, kept, PUSH_ASKED, useSession } from './session';

type Notifications = typeof import('expo-notifications');
let N: Notifications | null = null;
// The token module, as the point of it all: a build without it skips the require, which would throw.
if (requireOptionalNativeModule('ExpoPushTokenManager')) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it
    N = require('expo-notifications');
  } catch {
    N = null;
  }
}

async function pushStatus(): Promise<PushStatus> {
  if (!N) return 'off';
  try {
    const p = await N.getPermissionsAsync();
    if (p.granted || p.ios?.status === N.IosAuthorizationStatus.PROVISIONAL) return 'on';
    return p.canAskAgain ? 'ask' : 'off';
  } catch {
    return 'off';
  }
}

let me: string | null = null; // the account signed in, as PushHost last saw it
let token: string | null = null; // this install's APNs or FCM token
let sent: { me: string; token: string } | null = null; // as the API last took it
// ponytail: __DEV__ picks the APNs environment, as the host apps do; a dev-client build is on sandbox.
const ENV = __DEV__ ? 'sandbox' : 'production';
function sendToken() {
  if (!me || !token || (sent?.me === me && sent.token === token) || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
  const mine = { me, token };
  sent = mine; // claimed now, so a second call meanwhile doesn't send it twice
  void api.authed<null>('PUT', '/me/push-device', { app: 'hq', platform: Platform.OS, env: ENV, token }).then((r) => {
    if (!r.ok && sent === mine) sent = null; // tried again at the next launch, sign-in or roll
  });
}

// Android shows nothing, and from Android 13 never asks, until a channel exists.
async function channel() {
  if (N && Platform.OS === 'android') await N.setNotificationChannelAsync('default', { name: 'Orbit HQ', importance: N.AndroidImportance.HIGH });
}
async function register() {
  if (!N) return;
  try {
    await channel();
    token = (await N.getDevicePushTokenAsync()).data;
    sendToken();
  } catch {
    // Android without the FCM project yet, or no network: tried again next launch; a token read before stays
  }
}
// The phone's own prompt; granted, the token goes to the API.
async function ask() {
  if (!N) return;
  try {
    await channel(); // before the prompt, or Android 13 never shows it
    const p = await N.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
    if (p.granted) await register();
  } catch {
    // no prompt: Settings is the way back
  }
}

/** The app icon's number. */
export function setBadge(n: number) {
  N?.setBadgeCountAsync(n).catch(() => {});
}

/** Account's Notifications row: the status (null until read; read again on coming back from Settings) and its tap, or
 * null on a build without the module (no row). A tap asks while the phone still can, and opens Settings otherwise.
 * Turned on in Settings, the token is read and sent then, not at the next launch. */
export function usePush(): { status: PushStatus | null; tap: () => void } | null {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const read = useCallback(
    () =>
      void pushStatus().then((s) => {
        setStatus(s);
        if (s === 'on' && !token) void register();
      }),
    [],
  );
  useEffect(() => {
    if (!N) return;
    read();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && read());
    return () => sub.remove();
  }, [read]);
  if (!N) return null;
  const tap = () => void (status === 'ask' ? ask().then(read) : Linking.openSettings().catch(() => {}));
  return { status, tap };
}

// A tapped push, each once; held until the app can open it (`ready`), dropped without staff access. A tap after a
// minute away reaches JS before the root layout's AppState handler locks the app, so `relocks` holds it too: opened
// then, the lock screen would take the Stack away under it. Delete account holds it too: a root screen beside (in), so
// opening Notifications over it would stack a second copy of the app; it opens once Delete account closes.
let opened: string | null = null;
let held: import('expo-notifications').Notification | null = null;
let can = { ready: false, staff: false, relocks: () => false };
function openPush(n: import('expo-notifications').Notification) {
  if (n.request.identifier === opened) return;
  if (!can.ready || can.relocks()) {
    held = n;
    return;
  }
  opened = n.request.identifier;
  held = null;
  if (!can.staff) return;
  const id = pushId(n.request.content.data);
  if (id) void api.authed('POST', '/me/inbox/read', { app: 'hq', ids: [id] });
  router.push('/notifications' as Href);
}

// Mount once at the root (src/app/_layout.tsx), `ready` when the Stack is up (signed in, unlocked): banners while the
// app is open, a tapped push opens Notifications, the token at launch and sign-in, the one ask.
export function PushHost({ ready, relocks }: { ready: boolean; relocks: () => boolean }) {
  const session = useSession();
  const id = session?.me.id ?? null;
  const staff = !!session?.me.staff;
  const path = usePathname();
  const free = ready && path !== '/delete';
  useEffect(() => {
    me = id;
    if (id) sendToken();
    else {
      sent = null;
      setBadge(0);
    }
  }, [id]);
  useEffect(() => {
    can = { ready: free, staff, relocks };
    if (free && held) openPush(held);
    if (free && staff && N) {
      void pushStatus().then((s) => {
        if (!can.ready || !shouldAsk(staff, kept.get(PUSH_ASKED) === '1', s)) return; // locked again meanwhile: next time
        kept.set(PUSH_ASKED, '1');
        void ask();
      });
    }
  }, [free, staff, relocks]);
  useEffect(() => {
    if (!N) return;
    const n = N;
    // The Notifications screen keeps the icon's number (setBadge), so a push's own badge never fights it while open.
    n.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    const tapped = n.addNotificationResponseReceivedListener((r) => openPush(r.notification));
    try {
      const launched = n.getLastNotificationResponse();
      if (launched) openPush(launched.notification);
      n.clearLastNotificationResponse();
    } catch {
      // nothing launched the app
    }
    const rolled = n.addPushTokenListener((t) => {
      token = t.data;
      sendToken();
    });
    void pushStatus().then((s) => (s === 'on' ? register() : undefined));
    return () => {
      tapped.remove();
      rolled.remove();
    };
  }, []);
  return null;
}
