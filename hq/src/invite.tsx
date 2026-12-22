// Your invite, the staff gate's page for an account invited to the staff (HQ build plan PR 21; Galaxy's /onboarding):
// accept it, sign each paper ((in)/paper/[id].tsx), then wait for another staff member to confirm. The step is
// onboarding.ts's. Pull down to read it again (the gate also does on focus and on coming back to the app), so a wait that
// ends while the screen is open opens Home. Sign out and Delete account end every step (app/delete.tsx, App Store 5.1.1(v)).
import type { Me, MyStaffInvite } from '@orbit/contract';
import { Figures, Header, MEDIUM, Pill, Stat, Wide, layout, styles as ui } from '@orbit/mobile/parts';
import { showPhone } from '@orbit/mobile/signin';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { Fragment, useRef, useState } from 'react';
import { AccessibilityInfo, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Onboarding, shortDay } from './onboarding';
import { api, refreshMe, signOut } from './session';

const CHEVRON = require('../assets/chevron.png');

type Shown = Exclude<Onboarding, { at: 'noAccess' }>;

export function Invite({ invite, step, me, reload }: { invite: MyStaffInvite; step: Shown; me: Me; reload: () => void }) {
  const insets = useSafeAreaInsets();
  const [pulled, setPulled] = useState(false);
  const pull = () => {
    setPulled(true);
    void refreshMe().then(() => {
      setPulled(false);
      reload();
    });
  };
  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
    >
      <Header title="Your invite" />
      {step.at === 'accept' ? <Accept invite={invite} me={me} reload={reload} /> : <Progress invite={invite} step={step} />}
      <View style={s.end}>
        <Pill label="Sign out" onPress={signOut} />
        <Pill label="Delete account" onPress={() => router.push('/delete')} />
      </View>
    </ScrollView>
  );
}

function Accept({ invite, me, reload }: { invite: MyStaffInvite; me: Me; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const working = useRef(false); // `busy`, read at once: one request at a time
  const [said, setSaid] = useState<string | null>(null);
  // Accepted: read again, and the papers open. Refused (lapsed, already staff, set to be deleted…): the API's word, and
  // read again, as the invite may have moved on.
  const accept = async () => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setSaid(null);
    const r = await api.authed('POST', `/me/staff-invite/${invite.id}/accept`);
    working.current = false;
    setBusy(false);
    if (!r.ok) {
      setSaid(r.error.message);
      AccessibilityInfo.announceForAccessibility(r.error.message); // iOS has no live regions
    }
    reload();
  };
  const to = me.phone ? showPhone(me.phone) : 'the number on your account';
  return (
    <>
      <Text style={s.hero} accessibilityRole="header">
        {invite.invitedBy ? `${invite.invitedBy} invited you to Orbit’s staff` : 'You’re invited to Orbit’s staff'}
      </Text>
      <Text style={s.sub}>
        <Figures>{`${invite.roles.join(', ')} · Open until ${shortDay(invite.expiresAt)}`}</Figures>
      </Text>
      <Papers papers={invite.papers} />
      <Text style={s.note}>{`Accept, then sign each paper with a code on WhatsApp to ${to}. Your access starts once the last one is signed and another staff member confirms it.`}</Text>
      {said && <Text style={s.error}>{said}</Text>}
      <View style={s.button}>
        <Wide label={busy ? 'Accepting…' : 'Accept invite'} disabled={busy} onPress={() => void accept()} />
      </View>
    </>
  );
}

// Papers to sign, and the wait once they're signed: how many, a bar, the papers (each opens to sign or read again).
function Progress({ invite, step }: { invite: MyStaffInvite; step: Extract<Shown, { at: 'sign' | 'waiting' }> }) {
  const { signed, total } = step;
  const whose = invite.invitedBy ? `${invite.invitedBy}’s invite` : '';
  const label =
    step.at === 'sign' ? (
      <>
        {`Papers signed · ${whose ? `${whose}, open` : 'Open'} until `}
        <Text style={figures}>{shortDay(invite.expiresAt)}</Text>
      </>
    ) : (
      `Papers signed${whose && ` · ${whose}`}`
    );
  const next = step.at === 'sign' ? step.next : null;
  return (
    <>
      <View style={s.stat}>
        <Stat value={`${signed} of ${total}`} label={label} />
      </View>
      <View style={s.track} accessibilityRole="progressbar" accessibilityLabel="Papers signed" accessibilityValue={{ min: 0, max: total, now: signed }}>
        <View style={[s.fill, { width: `${total ? (signed / total) * 100 : 100}%` }]} />
      </View>
      {step.at === 'waiting' && <Text style={s.note}>Another staff member confirms your access next, and it starts then. Home opens here once it does.</Text>}
      <Papers papers={invite.papers} open />
      {next && (
        <View style={s.button}>
          <Wide label="Sign the next paper" onPress={() => router.push(`/paper/${next}`)} />
        </View>
      )}
    </>
  );
}

// The invite's papers between hairlines. Before accepting they have no id yet, and nothing opens.
function Papers({ papers, open = false }: { papers: MyStaffInvite['papers']; open?: boolean }) {
  return (
    <>
      <Text style={[ui.h2, s.h2]} accessibilityRole="header">
        Papers
      </Text>
      {papers.map((p, i) => {
        const line = !p.id ? 'After you accept' : p.signedAt ? `Signed ${shortDay(p.signedAt)}` : 'To sign';
        const id = open ? p.id : null;
        const lines = (
          <View style={s.lines}>
            <Text style={s.title}>{p.title}</Text>
            <Text style={s.line}>
              <Figures>{line}</Figures>
            </Text>
          </View>
        );
        return (
          <Fragment key={p.id ?? i}>
            {i > 0 && <View style={s.hairline} />}
            {id ? (
              <Pressable onPress={() => router.push(`/paper/${id}`)} accessibilityRole="button" style={({ pressed }) => [s.row, pressed && ui.pressed]}>
                {lines}
                <Image source={CHEVRON} style={ui.chevron} />
              </Pressable>
            ) : (
              <View style={s.row} accessible>
                {lines}
              </View>
            )}
          </Fragment>
        );
      })}
    </>
  );
}

const s = StyleSheet.create({
  hero: { marginTop: layout.block, marginHorizontal: layout.side, fontFamily: MEDIUM, fontSize: 26, lineHeight: 32, letterSpacing: -0.3, color: color.text },
  sub: { marginTop: space.small, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  h2: { marginBottom: space.small },
  row: { minHeight: 60, paddingHorizontal: layout.side, flexDirection: 'row', alignItems: 'center', gap: space.small },
  lines: { flex: 1 },
  title: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  line: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  hairline: { height: 1, marginHorizontal: layout.side, backgroundColor: stoneAt(0.12) },
  note: { marginTop: layout.block, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  error: { marginTop: 12, marginHorizontal: layout.side, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: color.text }, // as Sign in's
  button: { marginTop: layout.block, marginHorizontal: layout.side },
  stat: { marginTop: layout.block, marginHorizontal: layout.side },
  track: { height: 4, marginTop: layout.heading, marginHorizontal: layout.side, borderRadius: 2, overflow: 'hidden', backgroundColor: stoneAt(0.12) },
  fill: { height: '100%', borderRadius: 2, backgroundColor: color.accent },
  end: { marginTop: layout.section, flexDirection: 'row', justifyContent: 'center', gap: space.small },
});
