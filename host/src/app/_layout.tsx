import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold } from '@expo-google-fonts/dm-sans';
import { Sacramento_400Regular } from '@expo-google-fonts/sacramento';
import { color } from '@orbit/mobile/theme';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';

import { adminHosts } from '../launch/host';
import { PushHost } from '../push';
import { refreshMe, useSession } from '../session';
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
  // an Admin of (welcome with none), Station its tabs, Crew its name (index) until its own screens come.
  const session = useSession();
  const signedIn = !!session;
  const admin = isLaunch && !!session && adminHosts(session.me).length > 0;
  const onStation = isStation && !!session && seats(session.me).length > 0;
  const stationAdmin = isStation && !!session && seats(session.me).some((s) => s.role === 'admin'); // Desk has no money
  useEffect(() => {
    if (signedIn) void refreshMe(); // once a launch: the account as the API has it now
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at launch or sign-in
  }, [signedIn]);
  if (!loaded && !error) return null;
  const stack = (
    <>
      <StatusBar style="light" />
      <PushHost />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }}>
        {/* Station's own: in Launch and Crew a link to them goes nowhere, since they read Station's state. */}
        <Stack.Protected guard={onStation}>
          <Stack.Screen name="(station)" />
          <Stack.Screen name="walkin" options={SHEET} />
          <Stack.Screen name="you" options={SHEET} />
          {/* Venue's edits, Admins only (take 4). */}
          <Stack.Screen name="setup" options={SHEET} />
          {/* Money's Fee plan, Admins only (PLAY9a). */}
          <Stack.Screen name="feeplan" options={SHEET} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="signin" />
        </Stack.Protected>
        {/* Orbit Launch's own: in Station and Crew a link to them goes nowhere. */}
        <Stack.Protected guard={(isLaunch || isStation) && signedIn}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        {/* The request's steps, from welcome: Event Partner's three, Play Partner's venue two (X9). */}
        <Stack.Protected guard={(isLaunch || isStation) && signedIn}>
          <Stack.Screen name="request" />
        </Stack.Protected>
        <Stack.Protected guard={admin}>
          <Stack.Screen name="(launch)" />
          {/* Which host, with several. */}
          <Stack.Screen name="pick" />
          {/* Edit host, from the Host tab. */}
          <Stack.Screen name="host" />
          {/* An event's editor: New event, a draft's Continue, a card's Edit event. */}
          <Stack.Screen name="edit" />
          <Stack.Screen name="new" options={SHEET} />
          {/* The ticket scanner, full screen over Events, from an open event's Scan or Find someone (X6). */}
          <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', contentStyle: { backgroundColor: '#000' } }} />
          {/* An event's page, from its row in Events, and its Cancel sheet, from the page's menu (EVENT5). */}
          <Stack.Screen name="event/[id]" dangerouslySingular />
          <Stack.Screen name="cancel" options={SHEET} />
          <Stack.Screen name="refund" options={SHEET} />
        </Stack.Protected>
        {/* Money's sheets (X4), for a host's Admins in either app: ask for a payout, add or replace the bank account; and
            Orbit's host agreement, which payouts wait on. Not for Desk, even by a link. */}
        <Stack.Protected guard={stationAdmin || admin}>
          <Stack.Screen name="payout" options={SHEET} />
          <Stack.Screen name="bank" options={SHEET} />
          <Stack.Screen name="agreement" />
        </Stack.Protected>
        {/* Pushed over the tabs (welcome, Crew's screen), with its own back circle: anyone signed in, on every app, so a
            push about a seat just ended still opens it. */}
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="inbox" />
          {/* The Inbox's Settings, and Account (ways in, Delete account, Sign out) from Host, Venue, Crew and welcome. */}
          <Stack.Screen name="notifications" />
          <Stack.Screen name="account" />
          {/* An event's announcements and automatic messages, from Messages on its page. */}
          <Stack.Screen name="messages" />
        </Stack.Protected>
      </Stack>
    </>
  );
  // Keyed by account: signing out (or in as someone else) drops the last person's seat, day and writes in flight.
  return isStation ? <StationProvider key={signedIn ? session.me.id : 'out'}>{stack}</StationProvider> : stack;
}
