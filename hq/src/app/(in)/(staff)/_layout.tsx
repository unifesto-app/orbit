import type { MyStaffInvite } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Pill, styles as ui } from '@orbit/mobile/parts';
import { showPhone } from '@orbit/mobile/signin';
import { color, space } from '@orbit/mobile/theme';
import { Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Invite } from '../../../invite';
import { stepOf } from '../../../onboarding';
import { api, refreshMe, signOut, useSession } from '../../../session';
import { widgetsSee } from '../../../widgets/widgets';

// The staff gate: staff see the screens inside. An account without staff access (Join makes these) sees where its
// invite stands (invite.tsx): one to accept, papers to sign, a wait once they're signed; or No access. The invite is
// read again whenever the account is: refreshMe after unlocking, on coming back to the app, and on coming back here from
// a paper, so the last one signed (and access started) opens Home. Every one keeps Sign out and Delete account
// (app/delete.tsx, App Store 5.1.1(v)).
export const unstable_settings = { anchor: '(tabs)' };

export default function Staff() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const outside = !!me && !me.staff; // signed in without staff access
  // Keyed on the account. The first unlock mounts this screen, so that reads it; coming back to the app (relocked or not)
  // or from a paper reads it again in place, the last answer staying up meanwhile.
  const invite = useLoad(outside ? me.id : null, () => api.authed<MyStaffInvite | null>('GET', '/me/staff-invite'));
  const { reload } = invite;
  // The widgets: the papers an invite still has to sign, or nothing.
  const answered = outside ? invite.asOf?.getTime() : undefined;
  const step = stepOf(invite.data);
  const toSign = step.at === 'sign' ? step.total - step.signed : 0;
  useEffect(() => {
    if (answered) widgetsSee({ papers: { toSign, at: answered } });
  }, [answered, toSign]);
  useEffect(() => {
    if (!outside) return;
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void refreshMe().then(reload));
    return () => sub.remove();
  }, [outside, reload]);
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (seen.current && outside) void refreshMe().then(reload); // back from a paper
      seen.current = true;
    }, [outside, reload]),
  );

  if (!me) return <View style={ui.page} />; // signed out: the root guard takes over
  if (me.staff) return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }} />;
  if (invite.loading && !invite.data && !invite.error) return <View style={ui.page} />; // no answer yet
  if (!invite.error && invite.data && step.at !== 'noAccess') return <Invite invite={invite.data} step={step} me={me} reload={reload} />;
  // No access names where the invite must go: the account's own email or number (an invite to another email is lost
  // when its WhatsApp number signs in to an account that has one).
  const contacts = [me.email, me.phone && showPhone(me.phone)].filter(Boolean).join(' or ') || 'you';
  const copy = invite.error
    ? { title: 'Can’t check your invite', line: invite.error.message }
    : { title: 'No access', line: `Orbit HQ is for Orbit’s staff. Ask someone who manages staff to invite ${contacts}.` };
  return (
    <View style={[ui.page, s.middle, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Text style={ui.pageTitle} accessibilityRole="header">
        {copy.title}
      </Text>
      <Text style={ui.note}>{copy.line}</Text>
      <View style={[ui.out, s.pills]}>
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
