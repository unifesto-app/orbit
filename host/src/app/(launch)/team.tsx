// Host, Event Partner's third tab (route `team`), in the new look (EVENT8a, plan NB31; board
// docs/context/artifacts/event-partner-canvas/Host.dc.html, approved 23 Dec 2026):
// - Followers and Saves, each with what's new this week (GET /hosts/:id/stats);
// - Finish your page while the editor (app/host.tsx) has something to add (hostTab.ts's `missing`);
// - Host page: Name, logo and about and City open the editor, Kind shows (locked), Agreement opens app/agreement.tsx, and
//   Status opens the owner's moves (team.ts's statusMoves: POST /hosts/:id/<action>);
// - Team: you, the other Admins and invites (hostTab.ts's teamRows), and Add an Admin (POST /hosts/:id/team). A tap on
//   a row shows what it can do; a second tap on that does it (DELETE …/team/:seat, POST …/team/:seat/confirm);
// - Invites to this account from other hosts, when there are any (useInvites);
// - You: Account, Notifications and Help, then Sign out and the app's version.
// ponytail: Share page, the logo and Event teams wait for their APIs (no upload route; Crew slice H3.3), as before.
import { HOST_KINDS, type HostAgreement, type HostPage, type HostStats, type Me } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';
import { useLoad } from '@orbit/mobile/load';
import { Card, Field, Figures, PagePill, Pill, Section, Stat, layout, styles as ui } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, Skeleton } from '@orbit/mobile/states';
import { useTabBarScroll } from '@orbit/mobile/tabBar';
import { color, font, space } from '@orbit/mobile/theme';
import * as Application from 'expo-application';
import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ACT_WORD, type Host as HostOf, STATUS_WORD, type TeamAct, type TeamList, agreementWord, missing, newPill, teamRows, useHost } from '../../launch/host';
import { useInvites } from '../../launch/invites';
import { type StatusAction, statusMoves, statusNote } from '../../launch/team';
import { Glow, HostHead } from '../../launch/ui';
import { api, refreshMe, signOut, useSession } from '../../session';

const CHEVRON = require('../../../assets/tabs/chevron.png');
const kindOf = (k: string) => HOST_KINDS[k as keyof typeof HOST_KINDS] ?? k;
type Done = { ok: true } | { ok: false; error: { message: string } };

export default function Host() {
  const host = useHost();
  const me = useSession()?.me;
  // Keyed by host: switching host starts the tab afresh (no half-typed invite or armed row from the last one).
  return host && me ? <HostTab key={host.id} host={host} me={me} /> : null;
}

function HostTab({ host, me }: { host: HostOf; me: Me }) {
  const insets = useSafeAreaInsets();
  const onScroll = useTabBarScroll();
  const id = host.id;
  const page = useLoad<HostPage>(`host|${id}`, () => api.authed<HostPage>('GET', `/hosts/${id}`));
  const team = useLoad<TeamList>(`team|${id}`, () => api.authed<TeamList>('GET', `/hosts/${id}/team`));
  const stats = useLoad<HostStats>(`stats|${id}`, () => api.authed<HostStats>('GET', `/hosts/${id}/stats`));
  const agreement = useLoad<HostAgreement>(`agreement|${id}`, () => api.authed<HostAgreement>('GET', `/hosts/${id}/agreement`));
  const mine = useInvites(); // invites to this account, from any host
  const [armed, setArmed] = useState<string | null>(null); // the row showing its second tap: a seat's id, or 'status'
  const [adding, setAdding] = useState(false);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false); // a quick second tap doesn't post twice
  const [teamError, setTeamError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  // Back from the editor or from signing: read again (not on the first focus, which the loads above cover).
  const seen = useRef(false);
  const { reload: reloadPage } = page;
  const { reload: reloadAgreement } = agreement;
  useFocusEffect(
    useCallback(() => {
      if (seen.current) {
        reloadPage();
        reloadAgreement();
      }
      seen.current = true;
    }, [reloadPage, reloadAgreement]),
  );

  const p = page.data;
  const s = stats.data;
  const owner = !!p?.owner;
  const onOrbit = p?.status === 'live' || p?.status === 'paused'; // a suspended or archived host can't be edited
  const toFinish = p ? missing(p) : [];
  const moves = p ? statusMoves(p.status, owner, false) : []; // the API says why when bookings or payouts are open
  const note = p ? statusNote(p.status, owner, false) : undefined;
  const arm = (key: string) => setArmed((a) => (a === key ? null : key));

  // One write at a time; then what it changed is read again.
  async function write(run: () => Promise<Done>, setError: (e: string | null) => void, after: () => void) {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setError(null);
    const r = await run();
    working.current = false;
    setBusy(false);
    if (!r.ok) setError(r.error.message);
    else setArmed(null);
    after();
    return r.ok;
  }
  const teamWrite = (run: () => Promise<Done>) => write(run, setTeamError, team.reload);
  const doAct = (seat: string, act: TeamAct) =>
    void teamWrite(() => (act === 'confirm' ? api.authed('POST', `/hosts/${id}/team/${seat}/confirm`) : api.authed('DELETE', `/hosts/${id}/team/${seat}`)));
  const invite = async () => {
    if (await teamWrite(() => api.authed('POST', `/hosts/${id}/team`, { to: to.trim() }))) {
      setTo('');
      setAdding(false);
    }
  };
  const move = (action: StatusAction) =>
    void write(() => api.authed('POST', `/hosts/${id}/${action}`), setStatusError, () => {
      page.reload();
      void refreshMe(); // an archived host leaves the switcher
    });
  const reload = () => {
    page.reload();
    team.reload();
    stats.reload();
    agreement.reload();
    mine.invites.reload();
    void refreshMe(); // an Admin seat added or ended elsewhere
  };

  const head = (
    <>
      <Glow tint={host.bg} />
      <HostHead host={host} />
    </>
  );
  const top = { paddingTop: insets.top + 12, paddingBottom: insets.bottom + layout.section + 52 };

  if (!p || !team.data) {
    const error = page.error ?? team.error;
    return (
      <View style={ui.page}>
        <View style={top}>
          {head}
          {error && !page.loading && !team.loading ? (
            <Failed title="Couldn’t load your host" onRetry={reload} />
          ) : (
            <Loading label="Loading your host" style={st.loading}>
              <View style={st.stats}>
                <Skeleton width="60%" height={40} />
                <Skeleton width="60%" height={40} />
              </View>
              {[0, 1, 2].map((i) => (
                <View key={i} style={st.skelGroup}>
                  <Skeleton width={120} height={22} />
                  <Skeleton width="100%" height={156} />
                </View>
              ))}
            </Loading>
          )}
        </View>
      </View>
    );
  }

  const rows = teamRows(team.data, me.id);
  const waiting = mine.invites.data ?? [];
  const version = Application.nativeApplicationVersion;

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={top}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={page.loading || team.loading} onRefresh={reload} tintColor={color.secondary} />}
      >
        {head}

        {s && (
          <View style={st.stats}>
            <View style={st.stat}>
              <Stat value={whole(s.followers)} label="Followers" change={<New n={s.newFollowers} />} />
            </View>
            <View style={st.stat}>
              <Stat value={whole(s.saves)} label="Saves" change={<New n={s.newSaves} />} />
            </View>
          </View>
        )}

        {toFinish.length > 0 && (
          <View style={st.pills}>
            <PagePill label="Finish your page" onPress={() => router.push('/host')} />
          </View>
        )}

        <Section title="Host page" />
        <Card>
          <Line label="Name, logo and about" onPress={onOrbit ? () => router.push('/host') : undefined} />
          <Line label="Kind" value={kindOf(p.kind)} />
          <Line label="City" value={p.city} onPress={onOrbit ? () => router.push('/host') : undefined} />
          <Line
            label="Agreement"
            value={agreement.data ? agreementWord(agreement.data) : undefined}
            onPress={() => router.push({ pathname: '/agreement', params: { hostId: id } })}
          />
          <Line
            label="Status"
            value={STATUS_WORD[p.status]}
            onPress={moves.length > 0 && !busy ? () => arm('status') : undefined}
            right={
              armed === 'status' &&
              moves.map((m) => <Pill key={m.action} label={m.label.split(' ')[0]!} onPress={busy ? undefined : () => move(m.action)} spoken={m.label} />)
            }
          />
        </Card>
        {statusError && <Under><FailedLine>{statusError}</FailedLine></Under>}
        {note && (armed === 'status' || p.status === 'suspended') && <Text style={ui.note}>{note}</Text>}

        <Section title="Team" />
        <Card>
          {rows.map((r) => (
            <Line
              key={r.id}
              label={r.label}
              value={r.value}
              onPress={r.acts.length > 0 && !busy ? () => arm(r.id) : undefined}
              right={
                armed === r.id && r.acts.map((a) => <Pill key={a} label={ACT_WORD[a]} onPress={busy ? undefined : () => doAct(r.id, a)} spoken={`${ACT_WORD[a]} ${r.label}`} />)
              }
            />
          ))}
        </Card>
        {adding ? (
          <View style={st.adding}>
            <Field
              label="Their phone or email"
              value={to}
              onChangeText={setTo}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoFocus
              onSubmitEditing={() => void (to.trim() && !busy && invite())}
            />
            <View style={st.row}>
              <Pill label={busy ? 'Sending…' : 'Send invite'} onPress={to.trim() && !busy ? () => void invite() : undefined} />
              <Pill label="Cancel" onPress={() => setAdding(false)} />
            </View>
          </View>
        ) : (
          <View style={st.addPill}>
            <PagePill label="Add an Admin" onPress={() => setAdding(true)} />
          </View>
        )}
        {teamError && <Under><FailedLine>{teamError}</FailedLine></Under>}

        {waiting.length > 0 && (
          <>
            <Section title="Invites" />
            <Card>
              {waiting.map((i) => (
                <Line
                  key={i.id}
                  label={i.hostName}
                  value={i.accepted ? 'Waiting for them' : i.role === 'admin' ? 'Admin' : 'Crew'}
                  right={!i.accepted && <Pill label={mine.busy === i.id ? 'Accepting…' : 'Accept'} onPress={mine.busy ? undefined : () => void mine.accept(i)} />}
                />
              ))}
            </Card>
            {mine.error && <Under><FailedLine>{mine.error}</FailedLine></Under>}
          </>
        )}

        <Section title="You" />
        <Card>
          <Line label="Account" onPress={() => router.push('/account')} />
          <Line label="Notifications" onPress={() => router.push('/notifications')} />
          <Line label="Help and support" onPress={() => router.push('/help')} />
        </Card>

        <View style={st.end}>
          <Pill label="Sign out" onPress={signOut} />
          {version && (
            <Text style={st.version}>
              <Figures>{`Orbit Event Partner · Version ${version}`}</Figures>
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

/** This week's new followers or saves, "+32", in the change pill's look; nothing when none. */
function New({ n }: { n: number }) {
  const text = newPill(n);
  if (!text) return null;
  return (
    <View style={[ui.change, ui.up]} accessibilityLabel={`${n} new this week`}>
      <Text style={ui.changeText}>{text}</Text>
    </View>
  );
}

function Under({ children }: { children: ReactNode }) {
  return <View style={st.under}>{children}</View>;
}

/** A row in a group: its label, a grey value, and a > when it opens something. `right`, when set, stands in for the
 * value: the second tap's pills. */
function Line({ label, value, onPress, right }: { label: string; value?: string; onPress?: () => void; right?: ReactNode }) {
  const shown = right ? <View style={st.row}>{right}</View> : null;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={value ? `${label}, ${value}` : label}
      hitSlop={{ top: layout.pad / 2, bottom: layout.pad / 2 }}
      style={({ pressed }) => [ui.row, pressed && ui.pressed]}
    >
      <Text style={ui.label} numberOfLines={1}>
        {label}
      </Text>
      {shown ??
        (!!value && (
          <Text style={st.value} numberOfLines={1}>
            <Figures>{value}</Figures>
          </Text>
        ))}
      {onPress && !shown && <Image source={CHEVRON} style={ui.chevron} />}
    </Pressable>
  );
}

const st = StyleSheet.create({
  loading: { gap: layout.section },
  skelGroup: { marginHorizontal: layout.side, gap: layout.heading },
  stats: { marginTop: layout.block, marginHorizontal: layout.side, flexDirection: 'row', gap: 16 },
  stat: { flex: 1, minWidth: 0 },
  pills: { marginTop: layout.block, marginHorizontal: layout.side, flexDirection: 'row' },
  addPill: { marginTop: 12, marginHorizontal: layout.side, flexDirection: 'row' },
  adding: { marginTop: 12, marginHorizontal: layout.side, gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  under: { marginTop: space.small, marginHorizontal: layout.side },
  value: { flexShrink: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  end: { marginTop: layout.section, alignItems: 'center', gap: layout.heading },
  version: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
});
