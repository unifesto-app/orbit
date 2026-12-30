import { CONTACT, type MyPapers, type Security } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Card, Figures, Header, MEDIUM, Pill, Section, layout, styles as ui } from '@orbit/mobile/parts';
import { color, figures, font, space } from '@orbit/mobile/theme';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openPage } from '../../page';
import { canOpenStaff, devicesLabel, initials, maskEmail, maskPhone, papersLabel, roleLabel } from '../../account';
import { day } from '../../deleteSteps';
import { usePush } from '../../push';
import { pushLabel } from '../../pushState';
import { api, signOut, useSession } from '../../session';
import { usePapersSeen } from '../../widgets/host';

const WWW = 'https://heyorbit.in'; // Orbit's terms and privacy pages
const CHEVRON = require('../../../assets/chevron.png');
const COULDNT = 'Couldn’t load';
const failed = (load: { error: unknown; data: unknown }) => !!load.error && !load.data;
const open = (url: string) => () => Linking.openURL(url).catch(() => {});

// Account (Take 1, hq-canvas/Account.dc.html), in (in)/ so an account with no staff access reaches it too; it then
// shows no Work. A read that failed says "Couldn't load" on its row, and a tap reads it again. Reads only the person's own data: the session's `me`, GET /me/papers and GET /me/security. Lock and
// Appearance are fixed text (no settings behind them yet). Delete account is Sign-in's last row, red as the take has it,
// with the date once a deletion is asked for; it opens app/delete.tsx.
export default function Account() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const staff = me?.staff ?? null;
  const papers = useLoad<MyPapers>(me && staff ? `papers|${me.id}` : null, () => api.authed<MyPapers>('GET', '/me/papers'));
  usePapersSeen(papers);
  const sec = useLoad<Security>(me ? `security|${me.id}` : null, () => api.authed<Security>('GET', '/me/security'));
  const push = usePush(); // null on a build without push, its status null until read: no Notifications row
  const reloadPapers = papers.reload;
  // A paper signed on the web shows on coming back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'active' && reloadPapers());
    return () => sub.remove();
  }, [reloadPapers]);
  if (!me) return null; // the root layout sends a signed-out phone to Sign in
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <ScrollView style={ui.page} contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}>
      <Header title="Account" onBack={back} />

      <View style={[ui.card, s.head]}>
        <View style={s.circle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {me.photo ? (
            <Image source={{ uri: me.photo }} style={s.photo} accessibilityIgnoresInvertColors />
          ) : (
            <Text style={s.initials}>{initials(me.name)}</Text>
          )}
        </View>
        <View style={s.who}>
          <Text style={s.name} numberOfLines={2}>
            {me.name ?? 'Your account'}
          </Text>
          {staff && (
            <View style={s.tag}>
              <Text style={s.tagText}>{roleLabel(staff)}</Text>
            </View>
          )}
        </View>
      </View>

      {staff && (
        <>
          <Section title="Work" />
          <Card>
            {failed(papers) ? (
              <Line label="My papers" value={COULDNT} onPress={papers.reload} />
            ) : (
              <Line label="My papers" value={papersLabel(papers.data)} onPress={() => openPage('/papers')} />
            )}
            <Line label="My tickets" onPress={() => openPage('/tickets')} />
            <Line label="Roles" value={roleLabel(staff)} onPress={canOpenStaff(staff) ? () => openPage('/staff') : undefined} />
          </Card>
        </>
      )}

      <Section title="Sign-in" />
      <Card>
        {me.phone && <Line label="Phone" value={maskPhone(me.phone)} />}
        {me.email && <Line label="Email" value={maskEmail(me.email)} />}
        <Line label="Devices" {...(failed(sec) ? { value: COULDNT, onPress: sec.reload } : { value: devicesLabel(sec.data) })} />
        <Line label="Delete account" value={me.deletionDue ? day(me.deletionDue) : undefined} danger onPress={() => router.push('/delete')} />
      </Card>

      <Section title="App" />
      <Card>
        {push?.status && <Line label="Notifications" value={pushLabel(push.status)} onPress={push.tap} />}
        <Line label="Lock" value="After 1 min away" />
        <Line label="Appearance" value="Dark" />
      </Card>

      <Section title="Help" />
      <Card>
        <Line label="Help and support" onPress={open(`mailto:${CONTACT}`)} />
        <Line label="Terms" onPress={open(`${WWW}/terms`)} />
        <Line label="Privacy" onPress={open(`${WWW}/privacy`)} />
      </Card>

      <View style={s.end}>
        <Pill label="Sign out" onPress={signOut} />
        <Text style={s.version}>
          Orbit HQ · Version <Text style={figures}>{Constants.expoConfig?.version ?? ''}</Text>
        </Text>
      </View>
    </ScrollView>
  );
}

/** A row in a settings card: its label, a grey value, and a > when it opens something (nothing to open, no >). */
function Line({ label, value, danger = false, onPress }: { label: string; value?: string; danger?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'} hitSlop={{ top: layout.pad / 2, bottom: layout.pad / 2 }} style={({ pressed }) => [ui.row, pressed && ui.pressed]}>
      <Text style={[ui.label, danger && s.danger]}>{label}</Text>
      {!!value && (
        <Text style={s.value} numberOfLines={1}>
          <Figures>{value}</Figures>
        </Text>
      )}
      {onPress && <Image source={CHEVRON} style={ui.chevron} />}
    </Pressable>
  );
}

const CIRCLE = 72;
const s = StyleSheet.create({
  head: { marginTop: layout.block, flexDirection: 'row', alignItems: 'center', gap: layout.pad },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, borderWidth: 2, borderColor: color.border, backgroundColor: color.fill, justifyContent: 'center', alignItems: 'center' },
  initials: { fontFamily: font.title, fontSize: 24, color: color.text },
  photo: { width: CIRCLE - 4, height: CIRCLE - 4, borderRadius: (CIRCLE - 4) / 2 }, // inside the 2px rim
  who: { flex: 1, gap: 6, alignItems: 'flex-start' },
  name: { fontFamily: MEDIUM, fontSize: 22, lineHeight: 28, color: color.text },
  tag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: color.border },
  tagText: { fontFamily: font.label, fontSize: 12, lineHeight: 16, color: color.text },
  danger: { color: color.love }, // Delete account, red as the take (Account.dc.html) has it
  value: { flexShrink: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  end: { marginTop: layout.section, alignItems: 'center', gap: layout.heading },
  version: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
});
