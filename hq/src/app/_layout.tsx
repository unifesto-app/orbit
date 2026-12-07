import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold } from '@expo-google-fonts/dm-sans';
import { PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans';
import { color, font, space } from '@orbit/mobile/theme';
import { requireOptionalNativeModule } from 'expo';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, Text, View } from 'react-native';

import { mustUnlock } from '../lock';
import { PushHost } from '../push';
import { refreshMe, signOut, useSession } from '../session';
import { Splash } from '../splash';
import { Pill } from '../ui';

let auth: typeof import('expo-local-authentication') | null = null;
if (requireOptionalNativeModule('ExpoLocalAuthentication')) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it
    auth = require('expo-local-authentication');
  } catch {
    auth = null;
  }
}
// The native splash stays up until the fonts load, then src/splash.tsx takes over and fades out. expo-splash-screen
// checks for its own native module, so a build without it skips both calls instead of crashing.
SplashScreen.preventAutoHideAsync().catch(() => {});

const NO_PASSCODE = 'Set a passcode on this phone to use Orbit HQ.';

export default function Layout() {
  const [loaded, error] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold });
  // Signed out it shows Sign in; signed in, the (in) group, behind the lock while it's locked. Every screen but Sign in
  // lives in (in), so none can land outside this guard.
  const session = useSession();
  const signedIn = !!session;
  const [locked, setLocked] = useState(mustUnlock(null));
  const away = useRef<{ wall: number; mono: number } | null>(null);
  // Away long enough that coming back locks it: read by the handler below, and by a push tap, which can reach JS before it.
  const relocks = useCallback(() => away.current !== null && mustUnlock({ wall: Date.now() - away.current.wall, mono: performance.now() - away.current.mono }), []);
  useEffect(() => {
    if (signedIn) void refreshMe(); // once a launch: the account as the API has it now
    else setLocked(true); // signing out re-arms the lock, so the next sign-in in this run is asked for the passcode too
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at launch or sign-in
  }, [signedIn]);
  // Away a minute or more locks it again.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') away.current = { wall: Date.now(), mono: performance.now() };
      else if (state === 'active' && away.current !== null) {
        if (relocks()) setLocked(true);
        away.current = null;
      }
    });
    return () => sub.remove();
  }, []);
  const ready = loaded || !!error;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;
  return (
    <>
      <StatusBar style="light" />
      {signedIn && locked ? (
        <Lock
          onUnlock={() => {
            setLocked(false);
            void refreshMe(); // an invite accepted or a role taken away while it was locked shows now
          }}
        />
      ) : (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }}>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="signin" />
          </Stack.Protected>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="(in)" />
          </Stack.Protected>
        </Stack>
      )}
      <PushHost ready={signedIn && !locked} relocks={relocks} />
      <Splash />
    </>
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
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.big, backgroundColor: color.ground },
  title: { fontFamily: font.headline, fontSize: 28, lineHeight: 34, letterSpacing: -0.3, color: color.text, textAlign: 'center' },
  line: { marginTop: space.small, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary, textAlign: 'center' },
  pills: { marginTop: space.big, flexDirection: 'row', gap: space.small },
});
