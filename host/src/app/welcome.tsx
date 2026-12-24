// Signed in to Play Partner on no venue's team, or to Event Partner as the Admin of no host (Play Partner canvas, page
// "New look", NewWelcome, approved 23 Dec 2026; plan NB28 PLAY5; Event Partner draws it in its own words): "Hi, Meera"
// over the Iris glow, invites waiting for this account (GET /me/invites) with Accept and Not now (POST
// /invites/:id/accept), then List your venue (Host on Orbit) with Start a request, and Account and Sign out at the foot.
// An accepted Desk seat says so in Orbit's bubble while Today opens; an accepted Admin role starts once whoever added
// you confirms it's you, so it shows as waiting until then. Pull down to look for new invites. An account set to be
// deleted says so, with the day. The round Inbox stays beside the greeting: a seat just ended still has its message.
// Host on Orbit follows the latest Event Request (GET /me/event-request; NewChecking, NewChanges, NewDeclined, plan NB28
// PLAY6): Start a request, or the request's name with a dot and its word: Checking in Lilac (See request, Withdraw),
// Changes asked in amber with Orbit's note as its bubble (Edit request, Withdraw), Not approved in grey with Orbit's
// reason (Start a new request). Withdraw takes two taps. Approved, the account is read again and the Admin redirect below
// takes over. Event Partner sends anyone with somewhere to land there (launch/hosts.ts landing, EVENT13): an Admin to
// the tabs, an Event lead to their event, Crew to its door; it also lists an event's lead and Crew invites, named by the
// event, so accepting one (Crew start at once; a lead once confirmed) moves them on.
// Play Partner (X9) shows the same request card, as List your venue: a Venue request with no event. Approved, the new
// Admin seat on the Venue opens Today, which sends a venue not set up yet to setup. Another kind's approved request
// (sent from Event Partner) reads as no request here, whatever its state (welcomeState's venueOnly).
// Event Partner (canvas boards Welcome, Checking, Changes): the invite's host in a circle, and under the request's name
// its first event and when it was sent on one line ("Freshers Open Mic · Sent today, 7:10 PM").
import { markOf } from '@orbit/mobile/mark';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { Figures, Pill, layout, styles as ui } from '@orbit/mobile/parts';
import { FailedLine } from '@orbit/mobile/states';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import type { EventRequest } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { alpha, functional, palette } from '@orbit/tokens';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InboxButton } from '../inboxButton';
import { landing } from '../launch/hosts';
import { type Invite, useInvites } from '../launch/invites';
import { dayLabel, istDate } from '../launch/money';
import { errorText, requestCard, sentLabel, welcomeState } from '../launch/request';
import { Monogram } from '../launch/ui';
import { api, kept, PICKED_HOST, refreshMe, REQUEST_DRAFT, signOut, useSession } from '../session';
import { seats } from '../station/seats';
import { isStation } from '../variant';

const ROLE = { admin: 'Admin', crew: isStation ? 'Desk' : 'Crew', lead: 'Event lead' } as const;
// "Sat 20 Dec", the day an account's deletion is due, in India time.
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
// The board's glow from the top: Iris at 28%, 8% halfway, gone by 360.
const DOT = { lilac: color.accent, amber: functional.amber, grey: stoneAt(0.4) } as const;
const GLOW = `linear-gradient(180deg, ${alpha(palette.iris, 0.28)} 0%, ${alpha(palette.iris, 0.08)} 50%, ${alpha(palette.iris, 0)} 100%)`;

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const session = useSession();
  const me = session?.me ?? null;
  const { invites, busy, error, accept } = useInvites(!isStation);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [opening, setOpening] = useState<string | null>(null); // the venue whose Desk seat was just taken, till Today opens
  const request = useLoad<EventRequest | null>(me ? `request|${me.id}` : null, () => api.authed('GET', '/me/event-request'));
  const [said, setSaid] = useState<string | null>(null); // a refused withdraw
  const [withdrawing, setWithdrawing] = useState(false);
  const [arming, setArming] = useState(false); // Withdraw's first tap; a second within 3 seconds withdraws
  useEffect(() => {
    if (!arming) return;
    const t = setTimeout(() => setArming(false), 3000);
    return () => clearTimeout(t);
  }, [arming]);
  const r = request.data;
  const state = welcomeState(r, isStation);
  const approved = useRef(false);
  approved.current = state === 'approved';
  // Back from the form (sent, or left mid-way): read the request again, showing no card until it's in, so a request
  // just sent never shows as what it was. Not on the first focus, which the load covers. Approved, the account too.
  const [stale, setStale] = useState(false);
  useEffect(() => setStale(false), [request.data, request.error]); // each answer, good or not, is a new object
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (seen.current) {
        setStale(true);
        setSaid(null);
        request.reload();
        if (approved.current) void refreshMe();
      }
      seen.current = true;
    }, [request.reload]),
  );
  useEffect(() => {
    if (state === 'approved') void refreshMe(); // the new Admin seat, so the redirect to Events takes over
  }, [state, r?.id]);
  // The card shows only on an answer read this visit; while loading or after a failure, only the error (pull retries).
  const loaded = !request.loading && !request.error && !stale;

  // A Desk seat starts at once (an Admin one waits for its confirm): Orbit says so while the account is read again, and
  // Today opens with it. Read but no seat yet (no answer), the bubble goes, and a pull reads it again.
  async function take(i: Invite) {
    const desk = isStation && i.role === 'crew';
    await accept(
      i,
      desk
        ? () => {
            setHidden((s) => new Set(s).add(i.id));
            setOpening(i.hostName);
          }
        : undefined,
    );
    setOpening(null);
  }
  // Orbit's bubble said aloud as it appears: iOS has no live regions.
  const opened = opening && `You’re on ${opening}’s Desk. Opening Today…`;
  useEffect(() => {
    if (opened && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(opened);
  }, [opened]);
  const armedAt = useRef(0);
  const sending = useRef(false); // two taps in one frame both see the old state: one DELETE only
  async function withdraw() {
    if (sending.current) return;
    if (!arming) {
      armedAt.current = Date.now();
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility('Withdraw? Tap again');
      return setArming(true);
    }
    if (Date.now() - armedAt.current < 400) return; // a quick double-tap is one tap, not a withdraw
    sending.current = true;
    setArming(false);
    setWithdrawing(true);
    setSaid(null);
    const out = await api.authed('DELETE', '/me/event-request').finally(() => (sending.current = false));
    setWithdrawing(false);
    if (out.ok) kept.set(REQUEST_DRAFT, null); // an edit in progress goes with it
    else {
      const why = errorText(out.error);
      setSaid(why);
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(why);
    }
    request.reload();
  }
  if (!me) return null;
  if (isStation && seats(me).length) return <Redirect href="/today" />; // an accepted seat opens Today
  const to = isStation ? null : landing(me, 'launch', kept.get(PICKED_HOST));
  if (to && to.pathname !== '/welcome') return <Redirect href={to} />; // an Admin opens Events, a lead their event, Crew the door

  const first = me.name?.trim().split(/\s+/)[0];
  const waiting = (invites.data ?? []).filter((i) => !hidden.has(i.id));
  const card = r ? requestCard(state) : null;
  const above = waiting.length > 0 || !!opening; // List your venue sits further down under an invite or Orbit's bubble

  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={[styles.body, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 42) }]}
      refreshControl={
        <RefreshControl
          refreshing={invites.loading && !!invites.data}
          onRefresh={() => {
            invites.reload();
            setSaid(null);
            request.reload();
            void refreshMe();
          }}
          tintColor={color.secondary}
        />
      }
    >
      <View pointerEvents="none" style={[styles.glow, { backgroundImage: GLOW }]} />
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">
          {first ? `Hi, ${first}` : 'Hi'}
        </Text>
        <InboxButton />
      </View>
      {me.deletionDue && (
        <Text style={styles.line}>
          Your account is set to be deleted on <Text style={figures}>{dayOf(me.deletionDue)}</Text>. To keep it, open the Orbit app and tap Keep my account.
        </Text>
      )}

      {waiting.length > 0 && (
        <>
          <Text style={[ui.h2, styles.first]} accessibilityRole="header">
            Waiting for you
          </Text>
          <View style={styles.invites}>
            {waiting.map((i) => (
              <View key={i.id}>
                <View style={styles.invite}>
                  <View style={!isStation && styles.circle}>
                    <Monogram host={markOf({ id: i.hostId, name: i.hostName })} size={44} />
                  </View>
                  <View style={styles.inviteLines}>
                    <Text style={styles.inviteName}>{i.eventTitle ?? i.hostName}</Text>
                    <Text style={styles.role}>
                      {[ROLE[i.role], i.eventTitle ? i.hostName : null, i.accepted ? 'accepted, waiting for them to confirm it’s you' : null].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                </View>
                {!i.accepted && (
                  <View style={styles.pills}>
                    <Pill label={busy === i.id ? 'Accepting…' : 'Accept'} onPress={busy ? undefined : () => void take(i)} />
                    <Pill label="Not now" onPress={() => setHidden((s) => new Set(s).add(i.id))} />
                  </View>
                )}
              </View>
            ))}
          </View>
        </>
      )}
      {opened && (
        <View accessibilityLiveRegion="polite">
          <OrbitSays text={opened} />
        </View>
      )}
      {(invites.error || error) && (
        <View style={styles.failed}>
          <FailedLine>{error ?? invites.error!.message}</FailedLine>
        </View>
      )}

      {loaded && state === 'approved' && (
        <>
          <Text style={[ui.h2, above ? styles.after : styles.first]} accessibilityRole="header">
            Your request
          </Text>
          <Text style={styles.line}>{`Approved. Opening your ${isStation ? 'venue' : 'host'}…`}</Text>
        </>
      )}
      {loaded && state !== 'approved' && (r && card ? (
        <>
          <Text style={[ui.h2, above ? styles.after : styles.first]} accessibilityRole="header">
            {card.title}
          </Text>
          <View style={styles.cardHead} accessible>
            <Text style={styles.cardName} numberOfLines={1}>
              {r.host.name}
            </Text>
            <View style={styles.status}>
              <View style={[styles.dot, { backgroundColor: DOT[card.dot] }]} />
              <Text style={styles.cardLine}>{card.word}</Text>
            </View>
          </View>
          {isStation && r.event && state === 'waiting' && (
            <Text style={[styles.cardLine, styles.sent, styles.grey]}>
              {r.event.title} · <Text style={figures}>{dayLabel(istDate(Date.parse(r.event.startsAt)))}</Text>
            </Text>
          )}
          <Text style={[styles.cardLine, styles.sent, styles.grey]}>
            {!isStation && r.event && `${r.event.title} · `}
            {/* Waiting, its last send; after Orbit's answer (which moves updatedAt), when it was first sent. */}
            <Figures>{sentLabel(state === 'waiting' ? r.updatedAt : r.createdAt, Date.now())}</Figures>
          </Text>
          {card.note && r.note && (
            <View accessibilityLiveRegion="polite">
              <OrbitSays text={r.note} top={layout.heading} />
            </View>
          )}
          <View style={styles.pills}>
            <Pill label={card.open.label} onPress={() => router.push(card.open.href as '/request')} />
            {card.withdraw && (
              <Pill label={withdrawing ? 'Withdrawing…' : arming ? 'Withdraw? Tap again' : 'Withdraw'} onPress={withdrawing ? undefined : () => void withdraw()} />
            )}
          </View>
        </>
      ) : (
        <>
          <Text style={[ui.h2, above ? styles.after : styles.first]} accessibilityRole="header">
            {isStation ? 'List your venue' : 'Host on Orbit'}
          </Text>
          <Text style={styles.line}>Orbit checks it, usually within a day.</Text>
          <View style={styles.pills}>
            <Pill label="Start a request" onPress={() => router.push('/request')} />
          </View>
        </>
      ))}
      {(request.error || said) && (
        <View style={styles.failed}>
          <FailedLine>{said ?? request.error!.message}</FailedLine>
        </View>
      )}

      <View style={styles.foot}>
        <Pill label="Account" onPress={() => router.push('/account')} />
        <Pill label="Sign out" onPress={signOut} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1 },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 360 },
  head: { marginHorizontal: layout.side, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontFamily: font.headline, fontSize: 28, lineHeight: 34, color: color.text },
  line: { marginTop: space.small, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  first: { marginTop: layout.block }, // a section right under the greeting
  after: { marginTop: 48 }, // under an invite or Orbit's bubble
  invites: { gap: layout.block },
  invite: { marginHorizontal: layout.side, flexDirection: 'row', alignItems: 'center', gap: 12 },
  circle: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden' }, // Event Partner's host circle
  inviteLines: { flex: 1, gap: 2 },
  inviteName: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  role: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  pills: { marginTop: layout.heading, marginHorizontal: layout.side, flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  failed: { marginTop: layout.heading, marginHorizontal: layout.side },
  foot: { marginTop: 'auto', paddingTop: layout.block, flexDirection: 'row', justifyContent: 'center', gap: space.small },
  // The request: its name with the dot and word at the right, then when it was sent.
  cardHead: { marginHorizontal: layout.side, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  cardName: { flexShrink: 1, fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  dot: { width: 8, height: 8, borderRadius: 4 }, // the state's colour is an element, never the words
  cardLine: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.text },
  sent: { marginTop: 4, marginHorizontal: layout.side },
  grey: { color: color.secondary },
});
