import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold } from '@expo-google-fonts/dm-sans';
import { Sacramento_400Regular } from '@expo-google-fonts/sacramento';
import * as Sentry from '@sentry/react-native';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Animated, Dimensions, Platform } from 'react-native';

import { homeKept, whereOf } from '../events';
import { GateScreen, useGate } from '../gates';
import { keptAt } from '../kept';
import { useAnswered } from '../launch';
import { NoteHost } from '../note';
import { usePlace } from '../place';
import { PushHost } from '../push';
import { refreshAccount } from '../session';
import { sheet, SheetCard } from '../sheetCard';
import { scrubBreadcrumb, scrubEvent, scrubSpan, scrubTransaction } from '../scrub';
import { Splash } from '../splash/Splash';
import { color, RESOLUTION } from '../theme';
import { useLessMotion } from '../useLayout';
import { useNewVersion } from '../versions';
import { WidgetHost } from '../widgets/host';
import { layoutOf } from '../window';

// Sentry (owner, 23 Nov 2026: "add sentry to orbit"): crashes, errors and a fifth of app starts and screens as traces.
// The DSN comes in at build time: eas.json for EAS builds, app/.env on a Mac; without it Sentry stays off. The SDK's
// defaults send no personal data, and replay and screenshots stay off, so tickets, QR codes and payment sheets never
// leave the phone.
Sentry.init({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
  environment: __DEV__ ? 'development' : 'production',
  tracesSampleRate: __DEV__ ? 1 : 0.2,
  // The phone's position rides in discover and search URLs as lat and lng: no URL keeps its query string.
  enableNetworkBreadcrumbs: false, // the native layer's own, with full URLs, which beforeBreadcrumb never sees
  beforeBreadcrumb: scrubBreadcrumb,
  beforeSend: scrubEvent, // backstop: breadcrumbs the native layer merged into an event
  beforeSendSpan: scrubSpan,
  beforeSendTransaction: scrubTransaction,
});

// The tabs always sit under the location sheet, even when the app opens or reloads on /location, so Close has a
// screen to go back to (without it: "GO_BACK was not handled", and the sheet shows as a plain card).
export const unstable_settings = { anchor: '(tabs)' };

// On iOS every modal is see-through, so its own frosted glass shows (GlassFill in src/rows.tsx; owner, 15 Nov 2026: "Glass for
// all"). The venue's is a short sheet, as tall as what's in it, with a grabber.
// Android has no such glass, and there a modal is a plain push: the page under it stays drawn until the 450 ms
// slide ends, so a see-through one showed both pages at once, then snapped (owner's tablet video, 24 Dec 2026).
// In a window 700 or wider both are a card in the middle instead (src/sheetCard.tsx).
const BEHIND = { backgroundColor: Platform.OS === 'ios' ? 'transparent' : color.ground };
const MODAL = sheet({ presentation: 'modal', contentStyle: BEHIND } as const);
const SHEET = sheet({
  presentation: 'formSheet',
  sheetAllowedDetents: 'fitToContents',
  sheetGrabberVisible: true,
  contentStyle: BEHIND,
} as const);
const TALL = ['location', 'account/city']; // every city A to Z
// The sheets with nothing to lose, which a tap on the dimmed page closes. The rest hold a running slot, a payment or
// something typed, so a stray tap beside the card does nothing: they close by their X, or back.
const LOOSE = [...TALL, 'person/[id]', 'venue/[slug]', 'agenda/[slug]', 'faq/[slug]', 'terms/[slug]', 'fest/[fest]/[item]', 'legal'];

export default Sentry.wrap(RootLayout);

function RootLayout() {
  const [loaded, error] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    Sacramento_400Regular,
    'Inverter-Bold': require('@orbit/tokens/fonts/Inverter-Bold.otf'), // titles and numbers: font.headline, font.title and `figures` in the theme
    [RESOLUTION]: require('@orbit/tokens/fonts/Resolution.otf'), // big initials where a photo would be
  });
  // On a font load error, carry on with the system font rather than a stuck launch.
  const ready = loaded || !!error;
  const answered = useAnswered(usePathname());
  const where = whereOf(usePlace());
  const still = useLessMotion();
  const [opened] = useState(() => new Animated.Value(0)); // the launch's halves parting, which the app comes forward by
  const [splashLeaving, setSplashLeaving] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const gate = useGate();
  useNewVersion(splashDone && !gate);
  // The account as the API has it now: its name and roles may have changed since this phone last saw them.
  useEffect(() => {
    void refreshAccount();
  }, []);

  return (
    <>
      <StatusBar style="light" />
      {/* The first screen mounts underneath as soon as it can draw and is asked for, so the launch parts onto it; and if
          they go in before that, it mounts then, never a blank screen. */}
      {(ready || splashLeaving) && (
        // Out of a screen reader's reach on Android while a gate or the launch covers it; on iOS those are modal. Never
        // collapsed: coming and going with them, it would take every screen off and put it back.
        <Animated.View
          collapsable={false}
          style={[{ flex: 1 }, !splashDone && !still && { transform: [{ scale: opened.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}
          importantForAccessibility={gate || !splashDone ? 'no-hide-descendants' : 'auto'}>
        <Stack
          // On a tablet Account's menu stays put beside its pages (src/account/page.tsx), so they fade rather than slide.
          screenOptions={({ route }) => ({
            headerShown: false,
            contentStyle: { backgroundColor: color.ground },
            ...(route.name.startsWith('account/') && layoutOf(Dimensions.get('window').width).layout !== 'phone' && { animation: 'fade' as const }),
          })}
          screenLayout={({ route, options, children }) => (
            <SheetCard routeKey={route.key} short={options.presentation === 'formSheet'} tall={TALL.includes(route.name)} loose={LOOSE.includes(route.name)}>
              {children}
            </SheetCard>
          )}
        >
          {/* A phone's first open starts here, over the tabs (src/app/+native-intent.ts). No swipe back: it's left by its buttons, or Android's back. */}
          <Stack.Screen name="welcome" options={{ animation: 'fade', gestureEnabled: false }} />
          {/* The tabs, Home and Search (src/app/(tabs)/_layout.tsx), with the location as a sheet over them: swipe down
              on iOS, back on Android. */}
          <Stack.Screen name="location" options={MODAL} />
          {/* The chat, from the orb beside the tab bar: a full screen, not a sheet (owner, 19 Nov 2026), drawn over the
              tabs with no animation of the system's, as its own colours spread from the orb (src/app/chat.tsx). Singular, so a quick
              second tap on the orb doesn't stack a second chat. */}
          <Stack.Screen name="chat" dangerouslySingular options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
          {/* A speaker, guest or anyone on an event, as a sheet over the event page the same way. The event and host
              pages (event/[slug], host/[slug]) push over the tabs as plain screens. */}
          <Stack.Screen name="person/[id]" options={MODAL} />
          {/* One page per event: without an id the stack matches event pages by name alone, so the person sheet's
              dismissTo would rewrite the event under it with another one. With it, dismissTo goes back to that event
              if it's open, or puts the event in the sheet's place; and opening an event that's already open brings
              that page to the top rather than a second copy. `dangerouslySingular` (getId's new name in expo-router 58)
              keys each page by its filled-in path, event/<slug>. */}
          <Stack.Screen name="event/[slug]" dangerouslySingular />
          {/* From the event page: Where opens the venue as a short sheet ("short modal"), When the agenda as a full
              modal ("Agenda full modal"), owner, 15 Nov 2026. */}
          <Stack.Screen name="venue/[slug]" options={SHEET} />
          <Stack.Screen name="agenda/[slug]" options={MODAL} />
          {/* The event's FAQ and terms ("add Event FAQ & Terms & Conditions Modals"). */}
          <Stack.Screen name="faq/[slug]" options={MODAL} />
          <Stack.Screen name="terms/[slug]" options={MODAL} />
          {/* Booking: an event's tickets, and a slot at a place to play. */}
          <Stack.Screen name="book/[slug]" options={MODAL} />
          <Stack.Screen name="slot/[venue]" options={MODAL} />
          {/* How to pay, over either booking sheet (src/app/pay.tsx). */}
          <Stack.Screen name="pay" options={MODAL} />
          {/* Ask for a refund, over its ticket (src/app/refund/[id].tsx). */}
          <Stack.Screen name="refund/[id]" options={MODAL} />
          {/* Cancel a slot, over its ticket (src/app/slot-cancel/[id].tsx). */}
          <Stack.Screen name="slot-cancel/[id]" options={MODAL} />
          {/* Who's coming on a fest booking, renamed or removed, over its ticket (src/app/names/[id].tsx). */}
          <Stack.Screen name="names/[id]" options={MODAL} />
          {/* What the booker told the host, changed over its ticket (src/app/answers/[id].tsx). */}
          <Stack.Screen name="answers/[id]" options={MODAL} />
          {/* One thing inside a fest, from its page's Inside the fest. */}
          <Stack.Screen name="fest/[fest]/[item]" options={MODAL} />
          {/* Legal, from Account: every legal page in one sheet. */}
          <Stack.Screen name="legal" options={MODAL} />
          {/* The sign-in sheet (User flow), over whatever needed an account, so closing it lands back there. */}
          <Stack.Screen name="login" options={MODAL} />
          {/* Orbit's word before the phone's location prompt, and when location or push is blocked (src/app/allow.tsx). */}
          <Stack.Screen name="allow" options={MODAL} />
          {/* Sign-in and security's sheets: Confirm it's you before a change (and Change number or email), and Rename
              passkey. Google's return link, which Android hands to the router too, lands on an empty screen that leaves
              at once (src/app/google.tsx). */}
          <Stack.Screen name="account/verify" options={MODAL} />
          <Stack.Screen name="account/passkey-name" options={MODAL} />
          <Stack.Screen name="google" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
          {/* Saved lists (Saved events and lists doc): the heart's list modal, a full modal like the location's (owner,
              16 Nov 2026: "instead of toast use modal, when clicked on love", "fix that modal"; the short sheet cut its
              lists off); naming a list from Account › Saved or renaming one, a full modal too. */}
          <Stack.Screen name="lists/[event]" options={MODAL} dangerouslySingular />
          <Stack.Screen name="list-name" options={MODAL} />
          {/* You loved it: what was good, after a Loved it (src/app/loved/[event].tsx). */}
          <Stack.Screen name="loved/[event]" options={MODAL} dangerouslySingular />
          {/* Report an event or a host (X15), from its page's menu. */}
          <Stack.Screen name="report" options={MODAL} />
          {/* Your profile fades in over Account from its View profile (src/app/account/index.tsx), its top Account's
              panel grown. The swipe back still slides. */}
          <Stack.Screen name="account/profile" options={{ animation: 'fade' }} />
          {/* Edit profile's city for new events, the same city sheet as the location's. */}
          <Stack.Screen name="account/city" options={MODAL} />
        </Stack>
        </Animated.View>
      )}
      {/* The widgets and the icon's long-press menu, whose taps open a screen too (src/widgets/host.tsx). */}
      {(ready || splashLeaving) && <WidgetHost />}
      {/* What stands in front of the app, if anything: an update, a suspension, a deletion or new terms (src/gates.tsx).
          Once the launch is gone, as on iOS it's drawn over it. Keyed, so one gate's error never shows on the next. */}
      {splashDone && gate && <GateScreen key={gate.is} gate={gate} />}
      {/* The note (Undo after removing saves, and the like), over every screen (src/note.tsx). */}
      <NoteHost />
      {/* Push: a tapped push opens its screen, so only once the screens are there (src/push.tsx). */}
      {(ready || splashLeaving) && <PushHost />}
      {!splashDone && <Splash ready={ready && answered} keptAt={() => keptAt(homeKept(where))} opened={opened} onLeave={() => setSplashLeaving(true)} onDone={() => setSplashDone(true)} />}
    </>
  );
}
