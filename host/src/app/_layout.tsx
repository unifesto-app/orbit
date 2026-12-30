import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold } from '@expo-google-fonts/dm-sans';
import { Sacramento_400Regular } from '@expo-google-fonts/sacramento';
import { Splash } from '@orbit/mobile/splash';
import { color } from '@orbit/mobile/theme';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AppState, View } from 'react-native';

import { adminHosts } from '../launch/host';
import { eventSeats } from '../launch/hosts';
import { LinkHost } from '../linkHost';
import { PushHost } from '../push';
import { refreshMe, useSession } from '../session';
import { splashArt } from '../splash';
import { seats } from '../station/seats';
import { StationProvider } from '../station/state';
import { isLaunch, isStation } from '../variant';

// The short sheets (Station's walk-in and block, you, Venue's edits; Money's payout and bank in both apps) are see-through, so their own frosted glass shows, as the Orbit
// app's venue sheet: as tall as what's in them, with a grabber.
const SHEET = {
  presentation: 'formSheet',
  sheetAllowedDetents: 'fitToContents',
  sheetGrabberVisible: true,
  contentStyle: { backgroundColor: 'transparent' },
} as const;

export default function Layout() {
  const [loaded, error] = useFonts({ Sacramento_400Regular, DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, 'Inverter-Bold': require('@orbit/tokens/fonts/Inverter-Bold.otf') });
  // Every host app signs in: signed out it shows Sign in. Signed in, Event Partner shows its tabs on a host the account is
  // an Admin of (else a lead's event, Crew's Door, or welcome with no seat), Station its tabs.
  const session = useSession();
  const signedIn = !!session;
  const admin = isLaunch && !!session && adminHosts(session.me).length > 0;
  // EVENT13: an Event lead reaches their event, its Edit, Messages, Door and Money; Crew the Door alone. The API checks
  // each event (anyone else gets its 404); these only keep the rest of Event Partner out of reach.
  const held = isLaunch && session ? eventSeats(session.me) : [];
  const lead = held.some((x) => x.role === 'lead');
  const crew = held.some((x) => x.role === 'crew');
  const onStation = isStation && !!session && seats(session.me).length > 0;
  const stationAdmin = isStation && !!session && seats(session.me).some((s) => s.role === 'admin'); // Desk has no money
  useEffect(() => {
    if (signedIn) void refreshMe(); // once a launch: the account as the API has it now
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at launch or sign-in
  }, [signedIn]);
  // And on each return to the front, so a phone left running drops a seat that ended: the Door moves on to
  // wherever they land now (scan.tsx).
  useEffect(() => {
    if (!signedIn) return;
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void refreshMe());
    return () => sub.remove();
  }, [signedIn]);
  // The splash is up from the first render, on the native launch screen's Charcoal; the screens mount under it once the
  // fonts load (or fail, or it leaves by its own cap), so there is never a blank screen.
  const ready = loaded || !!error;
  const [splashLeaving, setSplashLeaving] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const stack = (
    <>
      {/* Once the splash is gone: a launching push can open a sheet, which iOS would show over it. So can a widget's or the long-press menu's. */}
      {splashDone && <PushHost />}
      {splashDone && <LinkHost />}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }}>
        {/* Station's own: in Launch a link to them goes nowhere, since they read Station's state. */}
        <Stack.Protected guard={onStation}>
          <Stack.Screen name="(station)" />
          <Stack.Screen name="walkin" options={SHEET} />
          <Stack.Screen name="you" options={SHEET} />
          {/* Today's Scan, full screen, for an Admin or Desk (PLAY14). */}
          <Stack.Screen name="checkin" options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: '#000' } }} />
          {/* Today's Week, full screen, for an Admin or Desk (PLAY15). */}
          <Stack.Screen name="week" options={{ presentation: 'fullScreenModal' }} />
          {/* Venue's edits, Admins only (take 4). */}
          <Stack.Screen name="setup" options={SHEET} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="signin" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="welcome" />
          {/* The request's steps, from welcome: Event Partner's three, Play Partner's venue two (X9). */}
          <Stack.Screen name="request" />
        </Stack.Protected>
        <Stack.Protected guard={admin}>
          <Stack.Screen name="(launch)" />
          {/* Which host, with several. */}
          <Stack.Screen name="pick" />
          {/* Edit host, from the Host tab. */}
          <Stack.Screen name="host" />
          <Stack.Screen name="new" options={SHEET} />
          {/* An event's Cancel sheet, from its page's menu (EVENT5), and its refund asks. */}
          <Stack.Screen name="cancel" options={SHEET} />
          <Stack.Screen name="refund" options={SHEET} />
        </Stack.Protected>
        <Stack.Protected guard={admin || lead}>
          {/* An event's editor: New event, a draft's Continue, a card's Edit event, a lead's Edit. */}
          <Stack.Screen name="edit" />
          {/* An event's page, from its row in Events; a lead lands on theirs. */}
          <Stack.Screen name="event/[id]" dangerouslySingular />
          {/* What its buyers answered, from Answers on its page (EVENT18). Never Crew's. */}
          <Stack.Screen name="answers" />
        </Stack.Protected>
        <Stack.Protected guard={lead}>
          {/* The lead's own Money: their event's statement. */}
          <Stack.Screen name="lead-money" />
        </Stack.Protected>
        <Stack.Protected guard={admin || lead || crew}>
          {/* The ticket scanner, full screen over Events, from an open event's Scan or Find someone (X6), a lead's Door or
              Account's; where Crew land. */}
          <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: '#000' } }} />
        </Stack.Protected>
        {/* Money's sheets (X4), for a host's Admins in either app: ask for a payout, add or replace the bank account; and
            Orbit's host agreement, which payouts wait on. Not for Desk, even by a link. */}
        <Stack.Protected guard={stationAdmin || admin}>
          <Stack.Screen name="payout" options={SHEET} />
          <Stack.Screen name="bank" options={SHEET} />
          {/* Money's Fee plan (PLAY9a, EVENT7). */}
          <Stack.Screen name="feeplan" options={SHEET} />
          <Stack.Screen name="agreement" />
        </Stack.Protected>
        {/* Pushed over the tabs (welcome, Crew's Account), with its own back circle: anyone signed in, on both apps, so a
            push about a seat just ended still opens it. */}
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="inbox" />
          {/* The Inbox's Settings, and Account (ways in, Delete account, Sign out) from Host, Venue, Crew's Door and welcome. */}
          <Stack.Screen name="notifications" />
          <Stack.Screen name="account" />
          {/* An event's announcements and automatic messages, from Messages on its page. */}
          <Stack.Screen name="messages" />
        </Stack.Protected>
      </Stack>
    </>
  );
  // Keyed by account: signing out (or in as someone else) drops the last person's seat, day and writes in flight.
  // The splash stays outside it, so nothing restarts it.
  return (
    <>
      <StatusBar style="light" />
      {(ready || splashLeaving) && (
        // Out of a screen reader's reach while the splash covers it. Never collapsed: coming and going, it would take
        // every screen off and put it back.
        <View collapsable={false} style={{ flex: 1 }} accessibilityElementsHidden={!splashDone} importantForAccessibility={splashDone ? 'auto' : 'no-hide-descendants'}>
          {isStation ? <StationProvider key={signedIn ? session.me.id : 'out'}>{stack}</StationProvider> : stack}
        </View>
      )}
      {!splashDone && <Splash art={splashArt} ready={ready} onLeave={() => setSplashLeaving(true)} onDone={() => setSplashDone(true)} />}
    </>
  );
}
