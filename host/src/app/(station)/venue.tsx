// Venue, for Admins, in the new look (Play Partner NewVenue, approved 23 Dec 2026; plan NB28 PLAY10): settings in cards,
// one label and value a row, no notes. From the Play and Hosts flow docs:
// - What you rent out: a row per kind ("12 PCs · ₹162/hr"), archived ones too, each opening the kind sheet (setup.tsx,
//   where Archive and Restore are); Add a kind;
// - Busy hours: when it was played over the last 4 weeks (PLAY16), only once there's enough to read;
// - Hours: days with the same hours in one row ("Mon to Thu"), each opening the Hours sheet on those days; how long
//   before the start players can cancel; the free count on Orbit (walk-ins logged);
// - Team: you, Admins and Desk, invites waiting (an invite ends by itself after 14 days); Invite;
// - Venue page: name, logo and about (the venue page sheet), Place, Desk phone, and Status, which opens the status sheet
//   (setup.tsx `status`: Pause, Archive, Resume, Restore) for the owner, or for anyone while Orbit has it suspended;
// - You: Account, Help and support, then Sign out and the app's version.
// Changes that would strand a booking are refused in the sheet, naming the bookings (Play). Desk never comes here.
// It's the API's venue and team (state.tsx useLiveVenue); a venue not set up yet shows only how to start.
import { type HostPage, VenueBusy } from '@orbit/contract';
import { useAmounts } from '@orbit/mobile/amounts';
import { useLoad } from '@orbit/mobile/load';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { Card, Figures, PagePill, Pill, Section, layout, styles as ui } from '@orbit/mobile/parts';
import { FailedLine } from '@orbit/mobile/states';
import { useTabBarScroll } from '@orbit/mobile/tabBar';
import { color, font, space } from '@orbit/mobile/theme';
import * as Application from 'expo-application';
import { type Href, router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AgreementBanner } from '../agreement';
import { STATUS_WORD } from '../../launch/host';
import { api, signOut } from '../../session';
import { BusyHours } from '../../station/busyCard';
import { busyHours } from '../../station/busyHours';
import { ARCHIVED } from '../../station/seats';
import { useVenue } from '../../station/state';
import { Top } from '../../station/ui';
import { cutoffRow, daysLeft, daysName, hourGroups, kindRow, LOST_SEAT, span } from '../../station/venue';

const CHEVRON = require('../../../assets/tabs/chevron.png');

export default function VenueTab() {
  const { venue: v, setup: s, load, said: told, tell, role, now, seat, changeSetup } = useVenue();
  const hostId = role === 'admin' ? seat?.hostId : undefined;
  // Again when /me says the venue's status moved (the status sheet reads /me again).
  const page = useLoad<HostPage>(hostId ? `host|${hostId}|${seat?.status}` : null, () => api.authed<HostPage>('GET', `/hosts/${hostId}`));
  // Busy hours, apart from the rest: until it first lands (never, with an API without it) the tab goes without; a failed fetch later keeps the last.
  const played = useLoad<VenueBusy | null>(hostId ? `busy|${hostId}` : null, () =>
    api.authed<unknown>('GET', `/venues/${hostId}/busy`).then((r) => (r.ok ? { ok: true, data: VenueBusy.safeParse(r.data).data ?? null } : r)),
  );
  // And each time the tab comes back, so a suspension by Orbit's staff (not in /me) shows.
  const reloadPage = page.reload;
  const reloadPlayed = played.reload;
  const focused = useRef(false); // the first focus is the first fetch
  useFocusEffect(useCallback(() => void (focused.current ? (reloadPage(), reloadPlayed()) : (focused.current = true)), [reloadPage, reloadPlayed]));
  const [said, setSaid] = useState<string | null>(null); // the walk-ins switch's refusal
  const [busy, setBusy] = useState(false);
  const [walkIns, setWalkIns] = useState<boolean | null>(null); // the switch's new value while it's sent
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
  const refresh = (
    <RefreshControl
      refreshing={false}
      onRefresh={() => {
        load.reload();
        page.reload();
        played.reload();
      }}
      tintColor={color.secondary}
    />
  );
  const p = page.data;
  // Only the owner moves it; anyone sees why while Orbit has it suspended.
  const status = p && (
    <Line
      label="Status"
      value={STATUS_WORD[p.status]}
      onPress={p.owner || p.status === 'suspended' ? () => open({ pathname: '/setup', params: { what: 'status' } }) : undefined}
    />
  );
  const head = <Top venue={v} caret />;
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
  const top = { paddingBottom: insets.bottom + space.big };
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
          </>
        )}
        {you}
      </ScrollView>
    );
  const hours = played.data ? busyHours(played.data, s.week, v.types.reduce((n, t) => n + t.count, 0)) : null;
  const kind = (id: string) => () => open({ pathname: '/setup', params: { what: 'kind', type: id } });
  return (
    <ScrollView style={ui.page} contentContainerStyle={top} onScroll={onScroll} scrollEventThrottle={16} refreshControl={refresh}>
      {head}
      {hostId && <AgreementBanner hostId={hostId} />}
      {seat?.status === 'archived' && <OrbitSays text={ARCHIVED} />}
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

      {hours && <BusyHours v={hours} />}

      <Section title="Hours" />
      <Card>
        {hourGroups(s.week).map((g) => (
          <Line key={g.days.join()} label={daysName(g.days)} value={span(g.open)} onPress={() => open({ pathname: '/setup', params: { what: 'day', days: g.days.join(',') } })} />
        ))}
        <Line label="Players can cancel" value={cutoffRow(s.cutoff)} onPress={() => open({ pathname: '/setup', params: { what: 'cutoff' } })} />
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
              value={`${x.role ?? 'Invite'} · ${x.accepted ? (x.acceptedBy ? `accepted by ${x.acceptedBy}` : 'accepted') : 'invited'}`}
              onPress={() => open({ pathname: '/setup', params: { what: 'invite', contact: x.id } })}
            />
          ))}
      </Card>
      <View style={st.after}>
        <PagePill label="Invite" onPress={() => open({ pathname: '/setup', params: { what: 'add', role: 'Desk' } })} />
      </View>

      <Section title="Venue page" />
      <Card>
        <Line label="Name, logo and about" onPress={() => open({ pathname: '/setup', params: { what: 'page' } })} />
        <Line label="Place" value={s.area || s.address} onPress={() => open({ pathname: '/setup', params: { what: 'field', key: 'address' } })} />
        <Line label="Desk phone" value={s.deskPhone} onPress={() => open({ pathname: '/setup', params: { what: 'field', key: 'deskPhone' } })} />
        {status}
      </Card>

      {you}
    </ScrollView>
  );
}

function Under({ children }: { children: ReactNode }) {
  return <View style={st.under}>{children}</View>;
}

/** A row in a card: its label, a grey value, and a > when it opens something. `right` stands in for the value and the >
 * (the walk-ins switch), beside the row's own Pressable so a screen reader reaches each. As Event
 * Partner's Host tab. */
function Line({ label, value, onPress, right }: { label: string; value?: string; onPress?: () => void; right?: ReactNode }) {
  const { said } = useAmounts();
  return (
    <View style={ui.row}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : 'text'}
        accessibilityLabel={said(value && !right ? `${label}, ${value}` : label)}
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
  after: { marginTop: 12, marginHorizontal: layout.side, flexDirection: 'row' },
  line: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.small },
  right: { flexDirection: 'row' },
  under: { marginTop: space.small, marginHorizontal: layout.side },
  value: { flexShrink: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  end: { marginTop: layout.section, alignItems: 'center', gap: layout.heading },
  version: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
});
