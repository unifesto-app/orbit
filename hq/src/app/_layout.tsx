import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold } from '@expo-google-fonts/dm-sans';
import { Pill } from '@orbit/mobile/parts';
import { Splash } from '@orbit/mobile/splash';
import { color, font, space } from '@orbit/mobile/theme';
import { requireOptionalNativeModule } from 'expo';
import { useFonts } from 'expo-font';
import { Stack, router, useFocusEffect, useNavigationContainerRef } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { AccessibilityInfo, AppState, BackHandler, Keyboard, Platform, StyleSheet, Text, View } from 'react-native';

import { mustUnlock, shut } from '../lock';
import { SheetsHidden } from '../sheet';
import { PushHost } from '../push';
import { refreshMe, signOut, useSession } from '../session';
import { Cover, splashArt } from '../splash';
import { WidgetHost } from '../widgets/host';

let auth: typeof import('expo-local-authentication') | null = null;
if (requireOptionalNativeModule('ExpoLocalAuthentication')) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it
    auth = require('expo-local-authentication');
  } catch {
    auth = null;
  }
}
// The native launch screen stays up until the fonts load, then the splash (src/splash.tsx) takes over, plays and fades
// out. expo-splash-screen checks for its own native module, so a build without it skips both calls, not crashes.
SplashScreen.preventAutoHideAsync().catch(() => {});

const NO_PASSCODE = 'Set a passcode on this phone to use Orbit HQ.';

export default function Layout() {
  const [loaded, error] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, 'Inverter-Bold': require('@orbit/tokens/fonts/Inverter-Bold.otf') });
  // Signed out it shows Sign in; signed in, the (in) group, under the lock while it's locked, and Delete account. Every
  // other screen lives in (in), so none can land outside the lock.
  const session = useSession();
  const signedIn = !!session;
  const [locked, setLocked] = useState(mustUnlock(null));
  const [opened, setOpened] = useState(false); // unlocked since sign-in: until then nothing of (in) mounts or loads
  const [splashDone, setSplashDone] = useState(false);
  const [covered, setCovered] = useState(false); // not in front: the app switcher's picture shows the splash, not staff data
  const away = useRef<{ wall: number; mono: number } | null>(null);
  const nav = useNavigationContainerRef();
  // Away long enough that coming back locks it: read by the handler below, and by a push tap, which can reach JS before it.
  const relocks = useCallback(() => away.current !== null && mustUnlock({ wall: Date.now() - away.current.wall, mono: performance.now() - away.current.mono }), []);
  useEffect(() => {
    if (signedIn) void refreshMe(); // once a launch: the account as the API has it now
    else {
      setLocked(true); // signing out re-arms the lock, so the next sign-in in this run is asked for the passcode too
      setOpened(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at launch or sign-in
  }, [signedIn]);
  // Away a minute or more locks it again. Covered from the moment it leaves the front: iOS's 'inactive' comes before the
  // app switcher takes its picture. Best effort: JS can be late for it, and Android's recents picture needs FLAG_SECURE.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setCovered(state !== 'active');
      shut.away = state !== 'active'; // now, not at the next render: a download can land in between
      if (state === 'background') away.current = { wall: Date.now(), mono: performance.now() };
      else if (state === 'active' && away.current !== null) {
        if (relocks()) {
          Keyboard.dismiss(); // a field left focused under the lock takes no typing
          shut.locked = true;
          // Android's date and time dialogs are native windows above the lock. Here, once active: dismiss throws when stopped.
          if (Platform.OS === 'android') for (const m of ['date', 'time'] as const) void DateTimePickerAndroid.dismiss(m).catch(() => {});
          setLocked(true);
          // Delete account sits above the lock, so a relock leaves it: the lock is what comes back, and a request it left
          // mid-way never goes on (delete.tsx's `live`). The focused route, all the way down (the root state starts with
          // expo-router's own __root slot); typed `never` as HQ declares no param list.
          const at = nav.getCurrentRoute() as { name: string } | undefined;
          if (at?.name === 'delete') {
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }
        }
        away.current = null;
      }
    });
    return () => sub.remove();
  }, [nav, relocks]);
  useEffect(() => {
    shut.locked = locked;
  }, [locked]);
  const ready = loaded || !!error;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;
  return (
    // Sheets are Modals, native windows above everything here: locked or out of front, they hide (sheet.tsx).
    <SheetsHidden.Provider value={locked || covered}>
      <StatusBar style="light" />
      {/* Out of a screen reader's reach while the splash covers it, which takes the touches. Never collapsed: coming and
          going, it would take every screen off and put it back. */}
      <View collapsable={false} style={s.fill} accessibilityElementsHidden={!splashDone} importantForAccessibility={splashDone ? 'auto' : 'no-hide-descendants'}>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }}
        // The lock covers (in) and stays out of its way: relocked, (in) stays where it was under it, hidden from touch,
        // VoiceOver and TalkBack, so unlocking goes back to the same screen. Delete account is a root screen above (in),
        // so it opens over the lock and Back comes back to it.
        screenLayout={({ route, children }) =>
          route.name === '(in)' ? (
            <View style={s.fill}>
              {opened && (
                <View style={s.fill} accessibilityElementsHidden={locked} importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}>
                  {children}
                </View>
              )}
              {locked && (
                <Lock
                  onUnlock={() => {
                    setLocked(false);
                    setOpened(true);
                    void refreshMe(); // an invite accepted or a role taken away while it was locked shows now
                  }}
                />
              )}
            </View>
          ) : (
            children
          )
        }
      >
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="signin" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(in)" />
          <Stack.Screen name="delete" />
        </Stack.Protected>
      </Stack>
      </View>
      <PushHost ready={signedIn && !locked} relocks={relocks} />
      <WidgetHost ready={signedIn && !locked} relocks={relocks} />
      {!splashDone && <Splash art={splashArt} ready onDone={() => setSplashDone(true)} />}
      {/* Last, so it covers the splash too. */}
      {covered && <Cover />}
    </SheetsHidden.Provider>
  );
}

// The phone's own unlock (Face ID or Touch ID, its passcode as the fallback), asked once on show and again from Unlock.
// A phone with no passcode, or a build without the module, stays locked: it never falls open.
function Lock({ onUnlock }: { onUnlock: () => void }) {
  const [why, setWhy] = useState<string | null>(null);
  const asking = useRef(false);
  async function ask() {
    if (!auth) return setWhy('Update Orbit HQ to unlock it.');
    if (asking.current) return;
    asking.current = true;
    try {
      if ((await auth.getEnrolledLevelAsync()) === auth.SecurityLevel.NONE) return setWhy(NO_PASSCODE);
      // Android: only strong (class 3) biometrics, never a weak face unlock, before the passcode.
      const r = await auth.authenticateAsync({ promptMessage: 'Unlock Orbit HQ', biometricsSecurityLevel: 'strong' });
      if (r.success) return onUnlock();
      setWhy(r.error === 'passcode_not_set' || r.error === 'not_enrolled' ? NO_PASSCODE : null);
    } catch {
      setWhy(null); // stays locked; Unlock asks again
    } finally {
      asking.current = false;
    }
  }
  useEffect(() => {
    void ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on show
  }, []);
  // Android's back leaves the app, as from any first screen, and never goes back a screen in what the lock hides. Only
  // while it's in front: over it, Delete account's back is its own.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        BackHandler.exitApp();
        return true;
      });
      return () => sub.remove();
    }, []),
  );
  // Said aloud when it appears: iOS has no live regions.
  useEffect(() => {
    if (why) AccessibilityInfo.announceForAccessibility(why);
  }, [why]);
  return (
    <View style={s.page}>
      <Text style={s.title} accessibilityRole="header">
        Orbit HQ is locked
      </Text>
      {why && <Text style={s.line}>{why}</Text>}
      <View style={s.pills}>
        <Pill label="Unlock" onPress={() => void ask()} />
        <Pill label="Sign out" onPress={signOut} />
        {/* A phone with no passcode never unlocks, so an account made on it is deleted from here (App Store 5.1.1(v)). */}
        <Pill label="Delete account" onPress={() => router.push('/delete')} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  page: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: space.big, backgroundColor: color.ground },
  title: { fontFamily: font.headline, fontSize: 28, lineHeight: 34, letterSpacing: -0.3, color: color.text, textAlign: 'center' },
  line: { marginTop: space.small, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary, textAlign: 'center' },
  pills: { marginTop: space.big, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.small },
});
