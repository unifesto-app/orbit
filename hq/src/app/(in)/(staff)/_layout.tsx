import { color, space } from '@orbit/mobile/theme';
import { Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { signOut, useSession } from '../../../session';
import { Pill, layout, styles as ui } from '../../../ui';

// The staff gate: an account with no staff access sees No access (an invite is answered on the web); staff see the
// screens inside.
export default function Staff() {
  const insets = useSafeAreaInsets();
  const session = useSession();
  if (session?.me.staff) return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }} />;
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
}

const s = StyleSheet.create({
  middle: { justifyContent: 'center' },
  out: { marginTop: space.big, marginHorizontal: layout.side, flexDirection: 'row' },
});
