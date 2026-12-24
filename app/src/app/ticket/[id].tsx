// A ticket (Booking doc, The ticket; Event day doc), opened from Account › Tickets, Home's ticket stack and the event
// page. In the new look (owner, 24 Dec 2026): the Pearl ticket, as Home's, opened out. The QR the crew scans at the gate,
// with how many it admits and the 8-character code they type when a QR won't scan; past the tear its stub, the event,
// which opens the event's page; then what the booking is, and what can be done with it. One QR per booking, admitting
// everyone on it. The QR is drawn on the phone (contract/src/qr.ts), so it shows with no signal.
// On a tablet the ticket is 480 wide in the middle; in landscape the rest sits beside it.
// Not here yet: Pass on, for free single tickets (it needs its own form), and a brighter screen at the gate
// (expo-brightness, a native rebuild). No wallet pass in v1 (Booking decision 8).
// Signed out (a link or a push opened it), a line and Sign in, and the ticket once signed in. The host's newest
// announcement for the event is on top (src/inboxStore.ts).
// A real ticket (a uuid id, P12.1) is the API's (GET /me/tickets/:id): its QR and code, how many it admits, the event,
// and the event's online link while it's live. The last answer is kept on the phone (src/session.ts keepTicket), drawn
// while it loads or with no signal. A cancelled one says so in plain words where the QR was. Before the start, a free one
// can be cancelled and a paid one's price asked back, once (src/app/refund/[id].tsx). Mock ids keep the mock ticket.
import { formatPrice, type Ticket as LiveTicket } from '@orbit/contract';
import { palette } from '@orbit/tokens';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bookings, payments } from '../../account/data';
import { Page, Pill, SignInNote } from '../../account/kit';
import { calendarLink, spacedCode } from '../../account/rules';
import { FactCard } from '../../fact';
import { dayLabel, timeLabel } from '../../inbox';
import { useAnnouncement } from '../../inboxStore';
import { openLink } from '../../openLink';
import { type Event, type Host, toEvent, toHost } from '../../events';
import { useLoad } from '../../load';
import { events, hosts, now as mockNow } from '../../mock';
import { GUTTER, PAGE_TOP } from '../../page';
import { QrCode } from '../../qrCode';
import { BackBar, Failed, Figures, HostSays, NotFound, Poster, TOP, Waiting } from '../../rows';
import { api, keepTicket, keptTicket, real, ticketsChanged, useSession, useSignedIn } from '../../session';
import { askLine, checkInLine, statusText, ticketCan, ticketLabel, ticketsApi, wasPaid } from '../../tickets';
import { color, figures, font, groundAt, space } from '../../theme';
import { useLayout } from '../../useLayout';

const WEB = 'https://heyorbit.in'; // the event's page on the web, for sharing
const mapsUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

export default function Ticket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useSignedIn();
  if (!signedIn)
    return (
      <Page title="Ticket">
        <SignInNote>Sign in to see this ticket.</SignInNote>
      </Page>
    );
  return real(id) ? <Live id={id} /> : <Mock id={id} />;
}

// What the ticket draws, from the mock's booking or the API's.
type Shown = {
  e: Event;
  host: Host;
  now: number;
  qr: string | null; // null once cancelled
  code: string | null;
  count: number;
  tier: string;
  booking?: string; // the mock's booking id; a real one's is internal
  status?: string; // a cancelled one's plain words
  checkIn?: string; // once anyone on it is in: "You’re in · 7:12 PM", "3 of 4 in · 7:12 PM"
  paid?: string; // the amount, or Free; none when the API doesn't say
  ask?: { line: string; answer: string | null }; // the refund asked for, and what whoever answered wrote
  group?: string;
  online?: string | null;
  onCancel?: () => void;
  onRefund?: () => void;
};

function Mock({ id }: { id: string }) {
  const b = bookings.find((x) => x.id === id);
  const e = b && events.find((x) => x.id === b.eventId);
  const host = e && hosts.find((h) => h.id === e.hostId);
  if (!b || !e || !host) return <NotFound what="ticket" />;
  const paid = payments.find((p) => p.eventId === e.id);
  return (
    <TicketView
      t={{
        e, host, now: mockNow, qr: b.qr, code: b.code, count: b.count, tier: b.tier, booking: b.id, group: b.group,
        paid: paid ? formatPrice(paid.pricePaise + paid.feePaise) : 'Free',
      }}
    />
  );
}

function Live({ id }: { id: string }) {
  const me = useSession()?.me.id ?? '';
  const page = useLoad(`ticket|${me}|${id}`, () => ticketsApi(api).one(id));
  const [cancelled, setCancelled] = useState<LiveTicket>();
  useEffect(() => {
    if (!page.data || cancelled) return; // never the confirmed answer over a cancel made here
    const ask = page.data.refundAsk ?? keptTicket(id)?.refundAsk ?? null; // nor a slow one from before an ask over the ask
    keepTicket({ ...page.data, refundAsk: ask });
  }, [id, page.data, cancelled]);
  // An ask made on the sheet over this page, from the phone's copy as it comes back; one never goes away, so it only adds.
  const [asked, setAsked] = useState<LiveTicket['refundAsk']>(null);
  useFocusEffect(useCallback(() => setAsked(keptTicket(id)?.refundAsk ?? null), [id]));
  const read = cancelled ?? page.data ?? (page.status === 404 ? null : keptTicket(id)); // the phone's copy until the answer comes
  if (!read) return page.status === 404 ? <NotFound what="ticket" /> : page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;

  const t = { ...read, refundAsk: read.refundAsk ?? asked };
  const now = Date.now();
  const can = ticketCan(t, now);
  const line = t.refundAsk && askLine(t.refundAsk);
  const cancel = () =>
    Alert.alert('Cancel this ticket?', 'Your seat goes back to the host at once.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel ticket',
        style: 'destructive',
        onPress: async () => {
          const r = await ticketsApi(api).cancel(t.id);
          if (!r.ok) return Alert.alert('Couldn’t cancel', r.error.message);
          setCancelled(r.data);
          ticketsChanged(r.data);
        },
      },
    ]);
  return (
    <TicketView
      t={{
        e: toEvent(t.event), host: toHost(t.event.host), now, qr: t.qr, code: t.code, count: t.quantity, tier: t.ticketType.name,
        status: statusText(t.status), checkIn: checkInLine(t), online: t.onlineLink,
        paid: t.paid ? formatPrice(t.paid.amountPaise) : wasPaid(t) ? undefined : 'Free', ask: line ? { line, answer: t.refundAsk!.answer } : undefined,
        onCancel: can.cancel ? cancel : undefined, onRefund: can.refund ? () => router.push(`/refund/${t.id}`) : undefined,
      }}
    />
  );
}

// The gate's half and the stub, on Pearl. `w` wide, its QR in proportion.
function PearlTicket({ t, w }: { t: Shown; w: number }) {
  const { e, host, now } = t;
  const live = !!t.qr && !!t.code;
  const when = ticketLabel(e.startsAt, now);
  return (
    <View style={[styles.ticket, { width: w }]}>
      <View style={styles.gate}>
        {t.qr && t.code ? (
          <>
            <QrCode value={t.qr} size={Math.round((w * 260) / 350)} ink={color.ground} />
            <Text style={styles.admits}>
              Admits <Text style={styles.num}>{t.count}</Text>
            </Text>
            <Text style={styles.code} selectable accessibilityLabel={`Ticket code ${t.code.split('').join(' ')}`}>
              {spacedCode(t.code)}
            </Text>
            {t.checkIn && (
              <Text style={styles.admits}>
                <Figures text={t.checkIn} />
              </Text>
            )}
          </>
        ) : (
          <Text style={styles.status}>{t.status}</Text>
        )}
      </View>
      {/* A dashed box clipped to its top edge: a dashed line on one side alone isn't drawn on both platforms. */}
      <View>
        <View style={styles.tear}>
          <View style={styles.dashes} />
        </View>
        <View style={[styles.notch, { left: -NOTCH / 2 }]} />
        <View style={[styles.notch, { right: -NOTCH / 2 }]} />
      </View>
      <Pressable
        onPress={() => router.push(`/event/${e.slug}`)}
        accessibilityRole="button"
        accessibilityLabel={`${e.title} by ${host.name}, ${live ? when : e.when}, ${e.area}`}
        accessibilityHint="Opens the event"
        style={({ pressed }) => [styles.stub, pressed && styles.pressed]}>
        <Poster media={e.poster} width={60} label={e.title} />
        <View style={styles.stubText}>
          <Text style={styles.host} numberOfLines={1}>{host.name}</Text>
          <Text style={styles.title} numberOfLines={2}>{e.title}</Text>
          <Text style={styles.when}>{live ? when : e.when}</Text>
          <View style={styles.foot}>
            <Text style={[styles.area, styles.grow]} numberOfLines={1}>{e.area}</Text>
            {live && !t.checkIn && Date.parse(e.startsAt) > now && (
              <Text style={styles.script} maxFontSizeMultiplier={1.2} accessible={false} importantForAccessibility="no">see you soon</Text>
            )}
          </View>
        </View>
      </Pressable>
    </View>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail} accessible>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}><Figures text={value} /></Text>
    </View>
  );
}

function TicketView({ t }: { t: Shown }) {
  const { width, layout } = useLayout();
  const insets = useSafeAreaInsets();
  const holder = useSession()?.me.name;
  const { e, host, now } = t;
  // The host's newest announcement sits on top (Notifications doc: a host announcement opens "the ticket, with the
  // announcement on top").
  const news = useAnnouncement(e.id);
  const place = [e.venue.name, e.venue.address].filter(Boolean).join(', ');
  const wide = layout === 'landscape';
  const w = layout === 'phone' ? width - 40 : wide ? 460 : 480;
  const small = layout === 'phone' ? 'small' : 'normal';

  const said = news && <HostSays host={host} text={news.text} line={<>{host.name} · <Text style={styles.num}>{dayLabel(news.at, now)}, {timeLabel(news.at)}</Text></>} />;
  const rest = (
    <>
      <FactCard flush>
        <Detail label="Ticket" value={t.tier} />
        {!!holder && <Detail label="Holder" value={holder} />}
        {t.booking && <Detail label="Booking" value={t.booking} />}
        {!!e.venue.name && <Detail label="Venue" value={e.venue.name} />}
        {t.paid && <Detail label="Paid" value={t.paid} />}
        {t.ask && (
          <View style={styles.asked}>
            <Detail label="Refund" value={t.ask.line} />
            {!!t.ask.answer && <Text style={styles.answer} accessibilityLabel={`Their answer: ${t.ask.answer}`}>{t.ask.answer}</Text>}
          </View>
        )}
      </FactCard>

      <View style={[styles.actions, wide && styles.start]}>
        <Pill label="Add to calendar" size={small} onPress={() => openLink(calendarLink({ title: e.title, startsAt: e.startsAt, place }))} />
        {!!e.venue.address && <Pill label="Directions" size={small} onPress={() => openLink(mapsUrl(place))} />}
        <Pill label="Share" size={small} onPress={() => Share.share({ message: `I’m going to ${e.title}, ${e.when}. ${WEB}/event/${e.slug}` })} />
        {t.online && <Pill label="Join online" size={small} onPress={() => openLink(t.online!)} />}
        {t.group && <Pill label="WhatsApp group" size={small} onPress={() => openLink(t.group!)} />}
      </View>

      {(t.onRefund || t.onCancel) && (
        <View style={styles.last}>
          {t.onRefund ? <Pill label="Ask for a refund" size="wide" onPress={t.onRefund} /> : <Pill label="Cancel ticket" size="wide" onPress={t.onCancel} />}
        </View>
      )}
    </>
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          { flexGrow: 1, paddingTop: insets.top + (layout === 'phone' ? TOP + space.small : PAGE_TOP), paddingBottom: insets.bottom + space.big },
          wide ? styles.beside : styles.column,
        ]}>
        {wide ? (
          <>
            <PearlTicket t={t} w={w} />
            <View style={styles.side}>
              {said}
              {rest}
            </View>
          </>
        ) : (
          <View style={{ width: w, gap: space.big }}>
            {said}
            <PearlTicket t={t} w={w} />
            {rest}
          </View>
        )}
      </ScrollView>
      <BackBar dark />
    </View>
  );
}

const NOTCH = 18;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  num: { ...figures }, // a count, date, time or price inside a line of words
  column: { alignItems: 'center' },
  beside: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: GUTTER },
  side: { flex: 1, maxWidth: 520, gap: space.big },

  ticket: { borderCurve: 'continuous', borderRadius: 16, backgroundColor: palette.pearl },
  gate: { alignItems: 'center', paddingTop: space.big, paddingHorizontal: 16, paddingBottom: NOTCH },
  admits: { marginTop: 14, fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.ground },
  // The code in two halves, spaced out so it reads aloud cleanly.
  code: { marginTop: 4, ...figures, fontSize: 20, lineHeight: 26, letterSpacing: 3, color: color.ground },
  status: { marginVertical: space.big, fontFamily: font.title, fontSize: 17, lineHeight: 22, textAlign: 'center', color: color.ground },
  tear: { height: 1.5, marginHorizontal: 14, overflow: 'hidden' },
  dashes: { height: 4, borderWidth: 1.5, borderStyle: 'dashed', borderColor: groundAt(0.22) },
  // Half in and half out of the ticket at each end of its tear.
  notch: { position: 'absolute', top: (1.5 - NOTCH) / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: color.ground },
  stub: { flexDirection: 'row', gap: 14, padding: 14 },
  stubText: { flex: 1, minWidth: 0, gap: 3 },
  host: { fontFamily: font.medium, fontSize: 12, lineHeight: 17, color: groundAt(0.66) },
  title: { fontFamily: font.title, fontSize: 17, lineHeight: 22, color: color.ground },
  when: { ...figures, fontSize: 14, lineHeight: 19, color: color.ground },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  area: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: groundAt(0.66) },
  script: { marginVertical: -4, fontFamily: font.script, fontSize: 26, lineHeight: 30, color: groundAt(0.55) },

  detail: { minHeight: 20, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 16 },
  label: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  value: { flexShrink: 1, textAlign: 'right', fontFamily: font.medium, fontSize: 15, lineHeight: 20, color: color.text },
  asked: { gap: 4 },
  answer: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.small },
  start: { justifyContent: 'flex-start' },
  last: { marginHorizontal: -20 }, // a wide pill brings the page's margins
});
