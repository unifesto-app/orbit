import { navFor } from '@orbit/contract';
import { space } from '@orbit/mobile/theme';
import { Redirect } from 'expo-router';
import { Fragment } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { signOut, useSession } from '../session';
import { Card, Pill, Row, Section, styles as ui } from '../ui';

const WEB = 'https://hq.heyorbit.in'; // Orbit HQ on the web, until each section is built here

// The home: the sections this person's staff permissions open, the same list as the web's side nav (@orbit/contract,
// hqNav.ts). Each row opens its page on the web for now; each section comes into the app in a later PR. Signed in with no
// staff access, it says so: an invite is answered on the web.
export default function Home() {
  const insets = useSafeAreaInsets();
  const session = useSession();
  if (!session) return <Redirect href="/signin" />;
  const { me } = session;
  if (!me.staff)
    return (
      <View style={[ui.page, s.middle, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <Text style={ui.pageTitle} accessibilityRole="header">
          No access
        </Text>
        <Text style={ui.note}>Orbit HQ is for Orbit’s staff. Ask someone who manages staff to invite you.</Text>
        <View style={s.out}>
          <Pill label="Sign out" onPress={signOut} />
        </View>
      </View>
    );
  return (
    <ScrollView style={ui.page} contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + space.big }}>
      <Text style={ui.pageTitle} accessibilityRole="header">
        Orbit HQ
      </Text>
      {me.name && <Text style={ui.note}>{me.name}</Text>}
      {navFor(me.staff).map((section) => (
        <Fragment key={section.title}>
          <Section title={section.title} />
          <Card>
            {section.items.map((item) => (
              <Row key={item.href} label={item.label} onPress={() => Linking.openURL(`${WEB}${item.href}`).catch(() => {})} />
            ))}
          </Card>
        </Fragment>
      ))}
      <View style={s.out}>
        <Pill label="Sign out" onPress={signOut} />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  middle: { justifyContent: 'center' },
  out: { marginTop: space.big, marginHorizontal: 20, flexDirection: 'row' },
});
