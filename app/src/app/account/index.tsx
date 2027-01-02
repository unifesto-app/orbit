// Account, opened from the profile circle in Home's header (owner, 15 Nov 2026: Profile, Tickets, Favorites, Payment
// Methods, History, Transactions, Refunds, Appearance, Settings, Permissions, Following, Login Methods / Passkeys /
// Sessions, Logout, "If anything i missed include"). A screen pushed over the tabs, not a third tab: the tabs are Home
// and Search only. Grouped from the flow docs:
// - Your events: Tickets is the Booking doc's Upcoming, History its Past (and cancelled); Saved is the owner's Favorites,
//   named as the heart's Save and the Discover doc's "Profile › Saved".
// - Money: Transactions (receipts), Refunds (the Booking doc's statuses), Payment methods (how to pay; nothing stored).
// - Settings: the Notifications doc's switches, the location, Appearance (dark only, as app.json) and Permissions.
// - Account: the User doc's one Sign-in and security screen (ways in, passkeys, devices), and Delete account.
// - Added from the docs: Help and support, Terms, Privacy, the version. Host on Orbit was here too, until the owner
//   took the Hosting group out; it's the Event Request screen now (src/app/account/host.tsx), which nothing opens yet.
// The rows themselves are src/account/page.tsx's, as a tablet's menu has the same ones beside the open page; opened
// there, Account shows its first page: Tickets, or Appearance signed out.
// Log out confirms first; Delete account opens its own screen with what goes and what blocks it.
import { router } from 'expo-router';
import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AccountFoot, LogOut } from '../../account/foot';
import { Page, Panel, Pill, Row, Rows } from '../../account/kit';
import { KeepAccount, menuFor } from '../../account/page';
import { ProfileHead, useFollows } from '../../account/profile';
import { day } from '../../account/rules';
import { useAds } from '../../content';
import { LocationRow } from '../../location/open';
import { OrbitAdStrip } from '../../orbitAd';
import { needsAccount, useSession, useViewer } from '../../session';
import { color, font, space } from '../../theme';
import { useLayout } from '../../useLayout';
import Appearance from './appearance';
import Tickets from './tickets';

export default function Account() {
  const viewer = useViewer(); // signed in or out on this phone (src/session.ts)
  const { width, layout } = useLayout();
  const ad = useAds('account')[0]; // Orbit's own live strip, from Galaxy's App content (src/content.ts)
  const due = useSession()?.me.deletionDue; // set to be deleted: Keep my account in place of Delete account
  useFollows(); // the profile's Following count, read here so it's ready when the profile opens

  if (layout !== 'phone') return viewer.signedIn ? <Tickets /> : <Appearance />;
  return (
    <Page>
      <Panel>
        {viewer.signedIn ? (
          // View profile opens it (owner, 19 Nov 2026: "replace swipe down, and change to button").
          <ProfileHead pill="View profile" onPress={() => router.push('/account/profile')} />
        ) : (
          // Signed out, only what works without an account; Sign in opens the sign-in sheet (src/app/login.tsx).
          <View style={styles.head}>
            <Text style={styles.name} accessibilityRole="header">
              Your account
            </Text>
            <View style={styles.headButtons}>
              <Pill label="Sign in" onPress={() => needsAccount()} />
            </View>
          </View>
        )}
      </Panel>

      {menuFor(viewer.signedIn).map((g) => (
        <Fragment key={g.title}>
          <Rows title={g.title}>
            {g.items.map((i) =>
              i.to === '/account/delete' && due ? (
                <Row key={i.label} icon={i.icon} label={`Deleted on ${day(due)}`} right={<KeepAccount />} />
              ) : i.to === '/location' ? (
                <LocationRow key={i.label}>{(open) => <Row icon={i.icon} label={i.label} chevron onPress={open} />}</LocationRow>
              ) : (
                <Row key={i.label} icon={i.icon} label={i.label} chevron onPress={() => router.push(i.to)} />
              ),
            )}
          </Rows>
          {/* One of Orbit's own ads, after Your events (owner, 19 Nov 2026: "add one in account", "move it after your
              events"). */}
          {g.title === 'Your events' && ad && <OrbitAdStrip ad={ad} width={width - 40} style={styles.ad} symbols />}
        </Fragment>
      ))}

      {viewer.signedIn && (
        <View style={styles.logOut}>
          <LogOut />
        </View>
      )}
      <AccountFoot />
    </Page>
  );
}

const styles = StyleSheet.create({
  ad: { marginTop: space.big },
  head: { marginHorizontal: 20, alignItems: 'center' },
  name: { marginTop: space.small + 4, fontFamily: font.headline, fontSize: 22, lineHeight: 28, color: color.text },
  headButtons: { marginTop: space.small + 4, flexDirection: 'row', gap: space.small },
  logOut: { marginTop: space.big },
});
