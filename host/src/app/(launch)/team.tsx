// Host, Event Partner's third tab (route `team`), in the new look (EVENT8a, plan NB31; board
// docs/context/artifacts/event-partner-canvas/Host.dc.html, approved 23 Dec 2026):
// - Followers and Saves, each with what's new this week (GET /hosts/:id/stats);
// - Finish your page while the editor (app/host.tsx) has something to add (hostTab.ts's `missing`);
// - Host page: Name, logo and about and City open the editor, Kind too (EVENT8b), Agreement opens app/agreement.tsx, and
//   Status opens the owner's moves (team.ts's statusMoves: POST /hosts/:id/<action>), and Verification its sheet
//   (launch/verifySheet.tsx, EVENT23), when the API sends `verification`;
// - Team: you, the other Admins and invites (hostTab.ts's teamRows), and Add an Admin (POST /hosts/:id/team). A tap on
//   a row shows what it can do; a second tap on that does it (DELETE …/team/:seat, POST …/team/:seat/confirm). The
//   owner's row opens the change of owner (launch/ownerSheet.tsx, EVENT27) when the API sends `ownership`; while one waits
//   on the reader, a pill at the top opens it too;
// - Invites to this account from other hosts, when there are any (useInvites);
// - You: Account, Notifications and Help, then Sign out and the app's version.
// ponytail: Share page, the logo and Event teams wait for their APIs (no upload route; Crew slice H3.3), as before.
import { HOST_KINDS, type HostAgreement, type HostOwnership, type HostPage, type HostStats, type HostVerification, type Me, OWNER_GONE, ownerView, ownerWaits, type OwnerWrite, VERIFY_GONE } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';
import { useLoad } from '@orbit/mobile/load';
import { Card, Field, Figures, PagePill, Pill, Section, Stat, layout, styles as ui } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, Skeleton } from '@orbit/mobile/states';
import { useTabBarScroll } from '@orbit/mobile/tabBar';
import { color, font, space } from '@orbit/mobile/theme';
import * as Application from 'expo-application';
import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { AccessibilityInfo, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ACT_WORD, type Call, type Host as HostOf, STATUS_WORD, type TeamAct, type TeamList, agreementWord, missing, moveWord, newPill, statusCall, teamCall, teamRows, useHost } from '../../launch/host';
import { useInvites } from '../../launch/invites';
import { ownerCall, ownerPill, ownerWord } from '../../launch/owner';
import { type OwnerSaid, OwnerSheet } from '../../launch/ownerSheet';
import { type StatusAction, statusMoves, statusNote } from '../../launch/team';
import { Glow, HostHead } from '../../launch/ui';
import { standing, statusHint, VERIFY_WORD } from '../../launch/verify';
import { VerifySheet } from '../../launch/verifySheet';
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
  const [verifying, setVerifying] = useState(false); // the Verification sheet
  const [answered, setAnswered] = useState<{ at: number; v: HostVerification } | null>(null); // what the last ask or withdraw answered
  // The change of owner's sheet, by what opened it, and what it said on closing, shown there.
  const [owning, setOwning] = useState<'pill' | 'row' | null>(null);
  const [ownerSaid, setOwnerSaid] = useState<(OwnerSaid & { by: 'pill' | 'row' }) | null>(null);
  // What the last step of one answered, and who the owner is since: the page, read again, may not have come yet.
  const [changed, setChanged] = useState<{ at: number; v: { o: HostOwnership; owner: boolean } } | null>(null);
  // Back from the editor or from signing: read again (not on the first focus, which the loads above cover).
  const seen = useRef(false);
  const { reload: reloadPage } = page;
  const { reload: reloadTeam } = team;
  const { reload: reloadAgreement } = agreement;
  useFocusEffect(
    useCallback(() => {
      if (seen.current) {
        reloadPage();
        reloadTeam(); // a push about a change of owner opens this tab
        reloadAgreement();
      }
      seen.current = true;
    }, [reloadPage, reloadTeam, reloadAgreement]),
  );

  const p = page.data;
  const s = stats.data;
  const v = standing(answered, page.asOf, p?.verification);
  const own = standing(changed, page.asOf, p?.ownership && { o: p.ownership, owner: p.owner });
  const owner = own?.owner ?? !!p?.owner;
  const onOrbit = p?.status === 'live' || p?.status === 'paused'; // a suspended or archived host can't be edited
  const toFinish = p ? missing(p) : [];
  const moves = p ? statusMoves(p.status, owner, false) : []; // the API says why when bookings or payouts are open
  const note = p ? statusNote(p.status, owner, false) : undefined;
  const clearErrors = () => {
    setTeamError(null);
    setStatusError(null);
    setOwnerSaid(null);
  };
  const arm = (key: string) => {
    clearErrors();
    setArmed((a) => (a === key ? null : key));
  };

  // One write at a time; then what it changed is read again.
  async function write(call: Call, setError: (e: string | null) => void, after: () => void) {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setError(null);
    const r: Done = await api.authed(call.method, call.path, call.body);
    working.current = false;
    setBusy(false);
    if (!r.ok) setError(r.error.message);
    else setArmed(null);
    after();
    return r.ok;
  }
  const doAct = (seat: string, act: TeamAct) => void write(teamCall(id, act, seat), setTeamError, team.reload);
  const invite = async () => {
    if (await write(teamCall(id, 'add', '', to), setTeamError, team.reload)) {
      setTo('');
      setAdding(false);
    }
  };
  const move = (action: StatusAction) =>
    void write(statusCall(id, action), setStatusError, () => {
      page.reload();
      void refreshMe(); // an archived host leaves the switcher
    });
  // Ask Orbit to verify the host (a link), or withdraw the ask (null); the sheet lets one go at a time. Refused too, the
  // page is read again: someone else may have asked, or Orbit answered.
  const verify = async (link: string | null) => {
    const r = await api.authed<HostVerification>(link === null ? 'DELETE' : 'POST', `/hosts/${id}/verification`, link === null ? undefined : { link });
    if (r.ok) setAnswered({ at: Date.now(), v: r.data });
    page.reload();
    if (r.ok) return null;
    return link === null && r.status === 404 ? VERIFY_GONE : r.error.message;
  };
  // A step of a change of owner, the sheet's to send. Refused too, everything it could have moved is read again: the page, the
  // team, the agreement (the owner's to sign) and the account (what only the owner may do).
  const changeOwner = async (w: OwnerWrite) => {
    const call = ownerCall(id, w);
    const r = await api.authed<HostOwnership>(call.method, call.path, call.body);
    const code = !r.ok && (r.error.error === 'needsFresh' || r.error.error === 'held');
    if (r.ok) setChanged({ at: Date.now(), v: { o: r.data, owner: w.does === 'accept' || owner } });
    if (!code) {
      page.reload();
      team.reload();
      agreement.reload();
      void refreshMe();
    }
    return !r.ok && r.status === 404 && (w.does === 'accept' || w.does === 'stop') ? { ...r, error: { ...r.error, message: OWNER_GONE } } : r;
  };
  const openOwner = (by: 'pill' | 'row') => {
    clearErrors();
    setArmed(null);
    setOwning(by);
  };
  const closeOwner = (said?: OwnerSaid) => {
    if (said && owning) {
      setOwnerSaid({ ...said, by: owning });
      // Once the sheet is gone: VoiceOver drops what's said while a screen changes.
      setTimeout(() => AccessibilityInfo.announceForAccessibility(said.text), 600);
    }
    setOwning(null);
  };
  const reload = () => {
    clearErrors();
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
      <HostHead host={host} verified={v ? v.state === 'verified' : p?.verified} />
    </>
  );
  // The tab bar is already in insets.bottom ((launch)/_layout.tsx), as on Events and Money.
  const top = { paddingTop: insets.top + 12, paddingBottom: insets.bottom + space.big };;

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
  const admins = team.data.members.filter((m) => m.role === 'admin');
  const ownerSeat = own && admins.find((m) => m.owner);
  const view = own && ownerView(own.o, own.owner);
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

        {s ? (
          <View style={st.stats}>
            <Count n={s.followers} fresh={s.newFollowers} label="Followers" />
            <Count n={s.saves} fresh={s.newSaves} label="Saves" />
          </View>
        ) : (
          stats.error && <Under><FailedLine>Couldn’t load followers and saves.</FailedLine></Under>
        )}

        {own && view && ownerWaits(own.o) && (
          <View style={st.pills}>
            <PagePill label={ownerPill(view, own.o)} onPress={() => openOwner('pill')} />
          </View>
        )}
        {ownerSaid?.by === 'pill' && <Under><OwnerLine said={ownerSaid} /></Under>}
        {toFinish.length > 0 && (
          <View style={st.pills}>
            <PagePill label="Finish your page" onPress={() => router.push('/host')} />
          </View>
        )}

        <Section title="Host page" />
        <Card>
          <Line label="Name, logo and about" onPress={onOrbit ? () => router.push('/host') : undefined} />
          <Line label="Kind" value={kindOf(p.kind)} onPress={onOrbit ? () => router.push('/host') : undefined} />
          <Line label="City" value={p.city} onPress={onOrbit ? () => router.push('/host') : undefined} />
          <Line
            label="Agreement"
            value={agreement.data ? agreementWord(agreement.data) : undefined}
            onPress={() => router.push({ pathname: '/agreement', params: { hostId: id } })}
          />
          <Line
            label="Status"
            value={STATUS_WORD[p.status]}
            onPress={moves.length > 0 ? () => arm('status') : undefined}
            disabled={busy}
            right={
              armed === 'status' &&
              moves.map((m) => <Pill key={m.action} label={moveWord(m.label)} onPress={busy ? undefined : () => move(m.action)} spoken={m.label} />)
            }
          />
          {v && (
            <Line
              label="Verification"
              value={VERIFY_WORD[v.state]}
              onPress={() => {
                clearErrors();
                setArmed(null);
                setVerifying(true);
              }}
              disabled={busy}
            />
          )}
        </Card>
        {statusError && <Under><FailedLine>{statusError}</FailedLine></Under>}
        {note && (armed === 'status' || p.status === 'suspended' || !owner) && <Text style={ui.note}>{note}</Text>}

        <Section title="Team" />
        <Card>
          {rows.map((r) => (
            <Line
              key={r.id}
              label={r.label}
              value={(own && view && r.id === ownerSeat?.id && ownerWord(view, own.o)) || r.value}
              waits={r.id === ownerSeat?.id && ownerWaits(own?.o)}
              onPress={r.id === ownerSeat?.id ? () => openOwner('row') : r.acts.length > 0 ? () => arm(r.id) : undefined}
              disabled={busy}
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
        {ownerSaid?.by === 'row' && <Under><OwnerLine said={ownerSaid} /></Under>}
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
      {verifying && v && (
        <VerifySheet
          page={p}
          v={v}
          write={verify}
          open={(go) => {
            setVerifying(false);
            if (go === 'editor') return router.push('/host');
            setArmed('status');
            // Once the sheet is gone: VoiceOver drops what's said while a screen changes.
            setTimeout(() => AccessibilityInfo.announceForAccessibility(statusHint(p.status)), 600);
          }}
          onClose={() => setVerifying(false)}
        />
      )}
      {owning && own && (
        <OwnerSheet
          host={p.name}
          status={p.status}
          o={own.o}
          owner={own.owner}
          name={ownerSeat?.name ?? null}
          admins={admins.length}
          write={changeOwner}
          sign={() => {
            setOwning(null);
            router.push({ pathname: '/agreement', params: { hostId: id } });
          }}
          onClose={closeOwner}
        />
      )}
    </View>
  );
}

/** Followers or Saves, with this week's new ones as "+32" in the change pill's look (none when nothing's new). Read as
 * one: "1,240 Followers, 32 new this week". */
function Count({ n, fresh, label }: { n: number; fresh: number; label: string }) {
  const pill = newPill(fresh);
  return (
    <View style={st.stat} accessible accessibilityLabel={`${whole(n)} ${label}${pill ? `, ${fresh} new this week` : ''}`}>
      <Stat
        value={whole(n)}
        label={label}
        change={
          pill && (
            <View style={[ui.change, ui.up]}>
              <Text style={ui.changeText}>{pill}</Text>
            </View>
          )
        }
      />
    </View>
  );
}

/** How a change of owner's sheet closed: a refusal as every other, else a quiet line. */
const OwnerLine = ({ said }: { said: OwnerSaid }) => (said.failed ? <FailedLine>{said.text}</FailedLine> : <Text style={st.said}>{said.text}</Text>);

function Under({ children }: { children: ReactNode }) {
  return <View style={st.under}>{children}</View>;
}

/** A row in a group: its label, a grey value, and a > when it opens something. `right`, when set, stands in for the
 * value and the >: the second tap's pills, beside the row's own Pressable (not in it) so VoiceOver reaches each. `waits`: the
 * value is something for them to answer, in full colour. */
function Line({ label, value, waits = false, onPress, disabled = false, right }: { label: string; value?: string; waits?: boolean; onPress?: () => void; disabled?: boolean; right?: ReactNode }) {
  return (
    <View style={ui.row}>
      <Pressable
        onPress={onPress}
        disabled={!onPress || disabled}
        accessibilityRole={onPress ? 'button' : 'text'}
        accessibilityLabel={value && !right ? `${label}, ${value}` : label}
        hitSlop={{ top: layout.pad / 2, bottom: layout.pad / 2 }}
        style={({ pressed }) => [st.line, pressed && ui.pressed]}
      >
        <Text style={ui.label} numberOfLines={1}>
          <Figures>{label}</Figures>
        </Text>
        {!right && !!value && (
          <Text style={[st.value, waits && st.waits]} numberOfLines={1}>
            <Figures>{value}</Figures>
          </Text>
        )}
        {onPress && !right && <Image source={CHEVRON} style={ui.chevron} />}
      </Pressable>
      {right && <View style={st.pillRow}>{right}</View>}
    </View>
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
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, // pills apart by more than their hitSlop twice
  line: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.small },
  pillRow: { flexDirection: 'row', gap: 12 }, // wider than the pills' hitSlop twice, so a tap can't land on its neighbour
  under: { marginTop: space.small, marginHorizontal: layout.side },
  value: { flexShrink: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  waits: { fontFamily: font.label, color: color.text },
  said: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  end: { marginTop: layout.section, alignItems: 'center', gap: layout.heading },
  version: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
});
