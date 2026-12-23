// Venue, for Admins, in the new look (Play Partner NewVenue, approved 23 Dec 2026; plan NB28 PLAY10): settings in cards,
// one label and value a row, no notes. From the Play and Hosts flow docs:
// - What you rent out: a row per kind ("12 PCs · ₹162/hr"), archived ones too, each opening the kind sheet (setup.tsx,
//   where Archive and Restore are); Add a kind;
// - Hours: each day of the week; how long before the start players can cancel; the free count on Orbit (walk-ins logged);
// - Team: you, Admins and Desk, invites waiting (an invite ends by itself after 14 days); Invite;
// - Venue page: name, logo and about (the web Console), Place, Desk phone, and Status, whose owner moves show on a tap
//   and go on a second (as Event Partner's Host tab: POST /hosts/:id/<action>; archiving lets an owner delete their account);
// - You: Account, Help and support, then Sign out and the app's version.
// Changes that would strand a booking are refused in the sheet, naming the bookings (Play). Desk never comes here.
// It's the API's venue and team (state.tsx useLiveVenue); a venue not set up yet shows only how to start.
// ponytail: one row per day, not "Mon to Thu": the day sheet edits one day. The head waits for PLAY7's shared Top.
import type { HostPage } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { Card, Figures, PagePill, Pill, Section, layout, styles as ui } from '@orbit/mobile/parts';
import { FailedLine } from '@orbit/mobile/states';
import { useTabBarScroll } from '@orbit/mobile/tabBar';
import { color, font, space } from '@orbit/mobile/theme';
import * as Application from 'expo-application';
import { type Href, router } from 'expo-router';
import { type ReactNode, useRef, useState } from 'react';
import { Image, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AgreementBanner } from '../agreement';
import { STATUS_WORD, moveWord, statusCall } from '../../launch/host';
import { type StatusAction, statusMoves, statusNote } from '../../launch/team';
import { Monogram } from '../../launch/ui';
import { api, refreshMe, signOut, useSession } from '../../session';
import { useVenue } from '../../station/state';
import { styles as station } from '../../station/ui';
import { daysLeft, kindRow, LOST_SEAT, span } from '../../station/venue';

const CHEVRON = require('../../../assets/tabs/chevron.png');
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const CONSOLE = 'https://console.heyorbit.in';

export default function VenueTab() {
  const { venue: v, setup: s, load, said: told, tell, role, now, seat, changeSetup } = useVenue();
  const hostId = role === 'admin' ? seat?.hostId : undefined;
  const page = useLoad<HostPage>(hostId ? `host|${hostId}` : null, () => api.authed<HostPage>('GET', `/hosts/${hostId}`));
  const me = useSession()?.me;
  const [said, setSaid] = useState<string | null>(null); // the walk-ins switch's refusal
  const [busy, setBusy] = useState(false);
  const [walkIns, setWalkIns] = useState<boolean | null>(null); // the switch's new value while it's sent
  const [armed, setArmed] = useState(false); // Status's moves showing, a second tap to go
  const [statusError, setStatusError] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const onScroll = useTabBarScroll();
  // One sheet per tap: a quick second tap doesn't push another.
  const last = useRef(0);
  const open = (href: Href) => {
    if (Date.now() - last.current < 800) return;
    last.current = Date.now();
    router.push(href);
  };
  if (role !== 'admin' || !load) return null; // settings are an Admin's
  const toConsole = () => Linking.openURL(CONSOLE).catch(() => {});
  const refresh = (
    <RefreshControl
      refreshing={false}
      onRefresh={() => {
        load.reload();
        page.reload();
      }}
      tintColor={color.secondary}
    />
  );
  const p = page.data;
  const moves = p ? statusMoves(p.status, p.owner, false) : []; // the API says why when bookings or payouts are open
  const note = p ? statusNote(p.status, p.owner, false) : undefined;
  const move = async (action: StatusAction) => {
    if (busy || !hostId) return;
    setBusy(true);
    setStatusError(null);
    const c = statusCall(hostId, action);
    const r = await api.authed(c.method, c.path);
    setBusy(false);
    if (!r.ok) setStatusError(r.error.message);
    else setArmed(false);
    page.reload();
    void refreshMe(); // an archived host leaves the switcher
  };
  const status = p && (
    <Line
      label="Status"
      value={STATUS_WORD[p.status]}
      onPress={moves.length > 0 ? () => (setStatusError(null), setArmed((a) => !a)) : undefined}
      right={armed && moves.map((m) => <Pill key={m.action} label={moveWord(m.label)} onPress={busy ? undefined : () => void move(m.action)} spoken={m.label} />)}
    />
  );
  const statusSaid = (
    <>
      {statusError && <Under><FailedLine>{statusError}</FailedLine></Under>}
      {note && (armed || p?.status === 'suspended' || !p?.owner) && <Text style={ui.note}>{note}</Text>}
    </>
  );
  const head = (
    <View style={st.head}>
      <View style={st.name}>
        <Monogram host={v} size={32} />
        <Text style={st.title} numberOfLines={1} accessibilityRole="header">
          {v.name}
        </Text>
      </View>
      <Pressable onPress={() => router.push('/you')} accessibilityRole="button" accessibilityLabel="You" hitSlop={4} style={station.me}>
        <Text style={station.meText}>{me?.name?.trim()[0]?.toUpperCase() ?? 'Y'}</Text>
      </Pressable>
    </View>
  );
  const you = (
    <>
      <Section title="You" />
      <Card>
        <Line label="Account" onPress={() => router.push('/account')} />
        <Line label="Help and support" onPress={() => router.push('/help')} />
      </Card>
      <View style={st.end}>
        <Pill label="Sign out" onPress={signOut} />
        {Application.nativeApplicationVersion && (
          <Text style={st.version}>
            <Figures>{`Orbit Play Partner · Version ${Application.nativeApplicationVersion}`}</Figures>
          </Text>
        )}
      </View>
    </>
  );
  const top = { paddingTop: insets.top + 12, paddingBottom: insets.bottom + space.big };
  const trouble = !load.error ? null : load.status === 0 ? 'Can’t reach Orbit. Pull to try again.' : load.status === 404 ? LOST_SEAT : load.error.message;
  // Before the venue lands, or a venue not set up yet: what to do.
  if (!s)
    return (
      <ScrollView style={ui.page} contentContainerStyle={top} refreshControl={refresh}>
        {head}
        {load.notSetUp ? (
          <>
            <OrbitSays text="Set up your venue: where it is, the desk phone and your hours. Then add what you rent out. Nobody can book till then." />
            <View style={st.after}>
              <PagePill label="Set up the venue" onPress={() => open({ pathname: '/setup', params: { what: 'first' } })} />
            </View>
          </>
        ) : (
          <OrbitSays text={trouble ?? 'Getting your venue…'} />
        )}
        {status && (
          <>
            <Section title="Venue page" />
            <Card>{status}</Card>
            {statusSaid}
          </>
        )}
        {you}
      </ScrollView>
    );
  const kind = (id: string) => () => open({ pathname: '/setup', params: { what: 'kind', type: id } });
  const cutoff = s.cutoff / 60;
  return (
    <ScrollView style={ui.page} contentContainerStyle={top} onScroll={onScroll} scrollEventThrottle={16} refreshControl={refresh}>
      {head}
      {hostId && <AgreementBanner hostId={hostId} />}
      {trouble && <OrbitSays text={trouble} />}
      {told && <OrbitSays text={told} />}

      <Section title="What you rent out" />
      {(v.types.length > 0 || !!s.archived?.length) && (
        <Card>
          {v.types.map((t) => (
            <Line key={t.id} label={t.name} value={kindRow(t)} onPress={kind(t.id)} />
          ))}
          {s.archived?.map((t) => <Line key={t.id} label={t.name} value="Archived" onPress={kind(t.id)} />)}
        </Card>
      )}
      <View style={st.after}>
        <PagePill label="Add a kind" onPress={() => open({ pathname: '/setup', params: { what: 'kind' } })} />
      </View>

      <Section title="Hours" />
      <Card>
        {WEEK.map((d) => (
          <Line key={d} label={DAY_NAMES[d]!} value={span(s.week[d] ?? null)} onPress={() => open({ pathname: '/setup', params: { what: 'day', dow: String(d) } })} />
        ))}
        <Line label="Players can cancel" value={`Up to ${cutoff} hr${cutoff === 1 ? '' : 's'} before`} onPress={() => open({ pathname: '/setup', params: { what: 'cutoff' } })} />
        <Line
          label="Show free count on Orbit"
          right={
            <Switch
              value={walkIns ?? s.logWalkIns}
              disabled={busy}
              onValueChange={(on) => {
                setWalkIns(on); // shown at once, back as it was on a refusal
                setBusy(true);
                setSaid(null);
                tell(null);
                void changeSetup((x) => ({ ...x, logWalkIns: on })).then((line) => (setBusy(false), setSaid(line), setWalkIns(null)));
              }}
              trackColor={{ true: color.accent, false: color.track }}
              thumbColor={color.text}
              accessibilityLabel="Show free count on Orbit"
            />
          }
        />
      </Card>
      {said && <Under><FailedLine>{said}</FailedLine></Under>}

      {/* ponytail: no "At your venue" (events asking to be here, Accept or Decline) or "Hosted here": they wait for the
          event-venue links API. */}

      <Section title="Team" />
      <Card>
        {s.team.map((m) => (
          <Line
            key={m.id}
            label={m.you ? 'You' : m.name}
            value={m.owner ? 'Owner' : m.role}
            onPress={m.you || m.owner ? undefined : () => open({ pathname: '/setup', params: { what: 'member', name: m.id } })}
          />
        ))}
        {s.invites
          .filter((x) => x.sent === undefined || daysLeft(x.sent, now) > 0) // the API leaves lapsed ones out too
          .map((x) => (
            <Line
              key={x.id}
              label={x.contact}
              value={`${x.role ?? 'Invite'} · ${!x.accepted ? 'invited' : x.byYou ? 'confirm' : 'accepted'}`}
              onPress={() => open({ pathname: '/setup', params: { what: 'invite', contact: x.id } })}
            />
          ))}
      </Card>
      <View style={st.after}>
        <PagePill label="Invite" onPress={() => open({ pathname: '/setup', params: { what: 'add', role: 'Desk' } })} />
      </View>

      <Section title="Venue page" />
      <Card>
        <Line label="Name, logo and about" onPress={toConsole} />
        <Line label="Place" value={s.area || s.address} onPress={() => open({ pathname: '/setup', params: { what: 'field', key: 'address' } })} />
        <Line label="Desk phone" value={s.deskPhone} onPress={() => open({ pathname: '/setup', params: { what: 'field', key: 'deskPhone' } })} />
        {status}
      </Card>
      {statusSaid}

      {you}
    </ScrollView>
  );
}

function Under({ children }: { children: ReactNode }) {
  return <View style={st.under}>{children}</View>;
}

/** A row in a card: its label, a grey value, and a > when it opens something. `right` stands in for the value and the >
 * (the walk-ins switch, Status's pills), beside the row's own Pressable so a screen reader reaches each. As Event
 * Partner's Host tab. */
function Line({ label, value, onPress, right }: { label: string; value?: string; onPress?: () => void; right?: ReactNode }) {
  return (
    <View style={ui.row}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : 'text'}
        accessibilityLabel={value && !right ? `${label}, ${value}` : label}
        hitSlop={{ top: layout.pad / 2, bottom: layout.pad / 2 }}
        style={({ pressed }) => [st.line, pressed && ui.pressed]}
      >
        <Text style={ui.label} numberOfLines={1}>
          {label}
        </Text>
        {!right && !!value && (
          <Text style={st.value} numberOfLines={1}>
            <Figures>{value}</Figures>
          </Text>
        )}
        {onPress && !right && <Image source={CHEVRON} style={ui.chevron} />}
      </Pressable>
      {right && <View style={st.right}>{right}</View>}
    </View>
  );
}

const st = StyleSheet.create({
  head: { marginHorizontal: layout.side, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  name: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flexShrink: 1, fontFamily: font.headline, fontSize: 24, lineHeight: 30, color: color.text },
  after: { marginTop: 12, marginHorizontal: layout.side, flexDirection: 'row' },
  line: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.small },
  right: { flexDirection: 'row', gap: 12 }, // wider than the pills' hitSlop twice, so a tap can't land on its neighbour
  under: { marginTop: space.small, marginHorizontal: layout.side },
  value: { flexShrink: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  end: { marginTop: layout.section, alignItems: 'center', gap: layout.heading },
  version: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
});
