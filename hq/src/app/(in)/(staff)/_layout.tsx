import { type MyStaffInvite, ONBOARDING_LINK } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { showPhone } from '@orbit/mobile/signin';
import { color, space } from '@orbit/mobile/theme';
import { Stack, router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, refreshMe, signOut, useSession } from '../../../session';
import { gateOf } from '../../../signinSteps';
import { Pill, styles as ui } from '../../../ui';

// The staff gate: staff see the screens inside. An account without staff access (Join makes these) sees where its
// invite stands: papers to sign on the web, a wait once they're signed, or No access. The invite is read again whenever
// the account is (refreshMe after unlocking, and on coming back to the app, often from signing on the web). Every one
// keeps Sign out and Delete account ((in)/delete.tsx, App Store 5.1.1(v)).
export const unstable_settings = { anchor: '(tabs)' };

const COPY = {
  papers: { title: 'Sign your papers', line: 'You’re invited to Orbit’s staff. Accept the invite and sign your papers on the web, then come back here.', link: 'Sign your papers' },
  waiting: { title: 'Papers signed', line: 'Your access starts once Orbit confirms it.', link: 'Open onboarding' },
} as const;

export default function Staff() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const outside = !!me && !me.staff; // signed in without staff access
  // Keyed on the account. Unlocking remounts this screen, so that reads it afresh; coming back to the app (often from
  // signing on the web) reads it again in place, the last answer staying up meanwhile.
  const invite = useLoad(outside ? me.id : null, () => api.authed<MyStaffInvite | null>('GET', '/me/staff-invite'));
  const { reload } = invite;
  useEffect(() => {
    if (!outside) return;
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void refreshMe().then(reload));
    return () => sub.remove();
  }, [outside, reload]);

  if (!me) return <View style={ui.page} />; // signed out: the root guard takes over
  if (me.staff) return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }} />;
  if (invite.loading && !invite.data && !invite.error) return <View style={ui.page} />; // no answer yet
  // No access names where the invite must go: the account's own email or number (an invite to another email is lost
  // when its WhatsApp number signs in to an account that has one).
  const contacts = [me.email, me.phone && showPhone(me.phone)].filter(Boolean).join(' or ') || 'you';
  const gate = gateOf(invite.data);
  const copy = invite.error
    ? { title: 'Can’t check your invite', line: invite.error.message, link: null }
    : gate === 'noAccess'
      ? { title: 'No access', line: `Orbit HQ is for Orbit’s staff. Ask someone who manages staff to invite ${contacts}.`, link: null }
      : COPY[gate];
  return (
    <View style={[ui.page, s.middle, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Text style={ui.pageTitle} accessibilityRole="header">
        {copy.title}
      </Text>
      <Text style={ui.note}>{copy.line}</Text>
      <View style={[ui.out, s.pills]}>
        {copy.link && <Pill label={copy.link} onPress={() => Linking.openURL(ONBOARDING_LINK).catch(() => {})} />}
        {invite.error && <Pill label="Try again" onPress={invite.reload} />}
        <Pill label="Sign out" onPress={signOut} />
        <Pill label="Delete account" onPress={() => router.push('/delete')} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  middle: { justifyContent: 'center' },
  pills: { flexWrap: 'wrap', gap: space.small },
});
