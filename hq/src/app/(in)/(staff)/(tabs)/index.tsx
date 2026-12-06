import { navFor } from '@orbit/contract';
import { space } from '@orbit/mobile/theme';
import { Fragment } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { signOut, useSession } from '../../../../session';
import { Card, Header, Pill, Row, Section, layout, styles as ui } from '../../../../ui';

const WEB = 'https://hq.heyorbit.in'; // Orbit HQ on the web, until each section is built here

// The home: the sections this person's staff permissions open, the same list as the web's side nav (@orbit/contract,
// hqNav.ts). Each row opens its page on the web for now; each section comes into the app in a later PR. Only staff get
// here: (staff)/_layout.tsx shows No access to everyone else.
export default function Home() {
  const insets = useSafeAreaInsets();
  const session = useSession();
  const me = session?.me;
  if (!me?.staff) return null; // the gates above never let this happen
  return (
    <ScrollView style={ui.page} contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + space.big }}>
      <Header title="Orbit HQ" />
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
  out: { marginTop: space.big, marginHorizontal: layout.side, flexDirection: 'row' },
});
