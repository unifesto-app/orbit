// A ticket (Booking doc, The ticket; Event day doc), opened from Account › Tickets, Home's ticket stack and the event
// page. In the new look (owner, 24 Dec 2026): the Pearl ticket, as Home's, opened out. The QR the crew scans at the gate,
// with how many it admits and the 8-character code they type when a QR won't scan; past the tear its stub, the event,
// which opens the event's page; then what the booking is, and what can be done with it. One QR per booking, admitting
// everyone on it. The QR is drawn on the phone (contract/src/qr.ts), so it shows with no signal.
// The ticket itself and the page round it are src/pearl.tsx's, shared with a slot's.
// The screen is at full brightness while the QR shows (src/bright.ts). Book a cab opens Uber, to the venue, until the
// event ends.
// Share a seat (a booking for several) and Pass on (a free ticket for one) open its claim link and the phone's share
// sheet (APP16); while it's open, or once a friend has claimed, Shared seats says who has one, with Take back. A claimed
// seat is given back to the friend it came from. A fest booking that named everyone lists them, with Edit until the start
// (src/app/names/[id].tsx; APP18). Your answers is what the booker told the host, with Edit until the start, or Answer when
// there's something still to say (src/app/answers/[id].tsx; EVENT18). On a hackathon team (APP23) it admits its holder alone and names the team, and Your team
// takes Shared seats' place: who's on it, its lead inviting, taking back and renaming. No wallet pass in v1 (Booking decision 8).
// Signed out (a link or a push opened it), a line and Sign in, and the ticket once signed in. The host's newest
// announcement for the event is on top (src/inboxStore.ts). Once it's over, if anyone on the ticket was let in, Orbit asks
// if you loved it there (APP13), for as long as the ticket is kept.
// It's the API's (GET /me/tickets/:id, P12.1): its QR and code, how many it admits, the event,
// and the event's online link while it's live. The last answer is kept on the phone (src/session.ts keepTicket), drawn
// while it loads or with no signal. A cancelled one says so in plain words where the QR was. Before the start, a free one
// can be cancelled and a paid one's price asked back, once, or all of it taken back when its date or place moved
// (src/app/refund/[id].tsx).
import { type Answer, formatPrice } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Share, StyleSheet, Text, View } from 'react-native';

import { Page, Pill, SignInNote } from '../../account/kit';
import { cabLink, calendarLink } from '../../account/rules';
import { remember } from '../../account/seen';
import { answerSaid } from '../../booking';
import { useBright } from '../../bright';
import { FactCard } from '../../fact';
import { dayLabel, timeLabel } from '../../inbox';
import { useAnnouncement } from '../../inboxStore';
import { openLink } from '../../openLink';
import { type Event, eventsApi, type Host, toEvent, toHost } from '../../events';
import { useLoad } from '../../load';
import { Detail, LastPill, mapsUrl, TicketPage, useActions } from '../../pearl';
import { Block, Failed, Figures, HostSays, LovedSays, NotFound, Poster, Waiting } from '../../rows';
import { api, keepTicket, keptTicket, real, ticketsChanged, useChangedTicket, useSession, useSignedIn } from '../../session';
import { indiaWhen } from '../../status';
import { admits, agedTitle, answersOn, canAnswer, canRenameTeam, askLine, checkInLine, claimText, namesOn, newest, statusText, teamNote, teamRows, ticketCan, ticketLabel, ticketsApi, wasPaid, wentOn } from '../../tickets';
import { color, figures, font, space } from '../../theme';

const WEB = 'https://heyorbit.in'; // the event's page on the web, for sharing

export default function Ticket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useSignedIn();
  if (!signedIn)
    return (
      <Page title="Ticket">
        <SignInNote>Sign in to see this ticket.</SignInNote>
      </Page>
    );
  return real(id) ? <Live id={id} /> : <NotFound what="ticket" />;
}

// What the ticket draws.
type Shown = {
  e: Event;
  host: Host;
  now: number;
  qr: string | null; // null once cancelled
  code: string | null;
  count: number;
  tier: string;
  status?: string; // a cancelled one's plain words
  went: boolean; // let in, and it's over: Loved it can be said
  checkIn?: string; // once anyone on it is in: "You’re in · 7:12 PM", "3 of 4 in · 7:12 PM"
  paid?: string; // the amount, or Free; none when the API doesn't say
  ask?: { line: string; answer: string | null }; // the refund asked for, and what whoever answered wrote
  online?: string | null;
  point: { lat: number | null; lng: number | null } | null; // the venue's, when the event has one
  onCancel?: () => void;
  onRefund?: () => void;
  cancelLabel: string;
  seats?: Seats;
  names: string[]; // who else is coming, when they were named
  onNames?: () => void; // while they can change
  answers: Answer[]; // to the host's questions
  onAnswers?: () => void; // while they can change, or be given
  team?: { name: string; rows: ReturnType<typeof teamRows>; note: string; onRename?: () => void }; // APP23
  fullUntil?: string; // its date or place moved: everything back until then
};

// Its claim link and the seats friends took (APP16).
type Seats = {
  claims: { id: string; name: string; in: boolean; onTakeBack: () => void }[];
  left: number; // to claim
  whole: boolean; // the link gives the whole ticket
  open: boolean; // the link works
  busy: boolean;
  onShare: () => void; // opens the link first when it isn't
  onClose: () => void;
};

function Live({ id }: { id: string }) {
  const me = useSession()?.me.id ?? '';
  const page = useLoad(`ticket|${me}|${id}`, () => ticketsApi(api).one(id));
  const changed = useChangedTicket(id); // here, or on the refund or names sheet over this page
  // What was changed here since the page was read (its claim link, a seat, the names, a refund) is newer than the read.
  const [atRead, setAtRead] = useState({ data: page.data, changed });
  if (atRead.data !== page.data) setAtRead({ data: page.data, changed });
  const [busy, setBusy] = useState(false);
  const working = useRef(false); // one at a time, even from two taps in a frame
  const read = useMemo(
    () => newest(page.data, changed, atRead),
    [page.data, changed, atRead],
  );
  useEffect(() => {
    if (read) keepTicket(read);
  }, [read]);
  const t = read ?? (page.status === 404 ? null : changed && changed.status !== 'confirmed' ? changed : keptTicket(id)); // the phone's copy until the answer comes
  useEffect(() => {
    if (t) remember([t.event]); // for the sheet Loved it opens, when nothing else on the phone has this event
  }, [t]);
  const now = Date.now();
  // The ticket has no questions on it, only answers: what can be asked of it is its event's.
  const asks = useLoad(t && canAnswer(t, now) ? `questions|${t.event.slug}` : null, () => eventsApi(api).event(t!.event.slug));
  if (!t) return page.status === 404 ? <NotFound what="ticket" /> : page.error ? <Failed message={page.error.message} retry={page.reload} /> : <Waiting />;

  const can = ticketCan(t, now);
  const who = namesOn(t, now);
  const told = answersOn(t, asks.data ? (asks.data.questions ?? []) : undefined, now);
  const line = t.refundAsk && askLine(t.refundAsk);
  // A team's lead cancels it for everyone; a teammate leaves it.
  const [cancelLabel, ask, warn, yes] = t.team?.lead
    ? ['Cancel team', 'Cancel your whole team?', 'Everyone on it loses their ticket, and the seats go back to the host at once.', 'Cancel team']
    : t.team
      ? ['Leave team', `Leave ${t.team.name}?`, 'Your ticket stops working, and your seat goes back to the team at once.', 'Leave team']
      : t.from
        ? ['Give seat back', 'Give your seat back?', `It goes back to ${t.from.name ?? 'the friend who shared it'} at once.`, 'Give it back']
        : ['Cancel ticket', 'Cancel this ticket?', 'Your seat goes back to the host at once.', 'Cancel ticket'];
  const cancel = () =>
    Alert.alert(ask, warn, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: yes,
        style: 'destructive',
        onPress: async () => {
          const r = await ticketsApi(api).cancel(t.id);
          if (!r.ok) return Alert.alert('Couldn’t cancel', r.error.message);
          ticketsChanged(r.data);
        },
      },
    ]);
  const seat = async (ask: Promise<Awaited<ReturnType<ReturnType<typeof ticketsApi>['openLink']>>>, failed: string) => {
    const r = await ask;
    if (!r.ok) {
      Alert.alert(failed, r.error.message);
      return null;
    }
    ticketsChanged(r.data);
    return r.data;
  };
  const once = (run: () => Promise<unknown>) => async () => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await run();
    } finally {
      working.current = false;
      setBusy(false);
    }
  };
  const share = once(async () => {
    const on = t.claimLink ? t : await seat(ticketsApi(api).openLink(t.id), 'Couldn’t make a link');
    if (on?.claimLink) await Share.share({ message: claimText(on, toEvent(on.event).when) });
  });
  const whole = t.quantity === 1;
  const seats: Seats | undefined =
    t.status === 'confirmed' && (t.claimable || t.claims?.length)
      ? {
          claims: (t.claims ?? []).map((k) => ({
            id: k.id, name: k.name ?? 'A friend', in: k.admitted > 0,
            onTakeBack: () =>
              Alert.alert(`Take the seat back from ${k.name ?? 'your friend'}?`, 'Their ticket stops working, and so does your link.', [
                { text: 'Keep it shared', style: 'cancel' },
                { text: 'Take back', style: 'destructive', onPress: () => void once(() => seat(ticketsApi(api).takeBack(t.id, k.id), 'Couldn’t take it back'))() },
              ]),
          })),
          left: t.claimable ?? 0, whole, open: !!t.claimLink && !!t.claimable, busy,
          onShare: () =>
            whole && !t.claimLink
              ? Alert.alert('Pass this ticket on?', 'Send the link to one person. Once they take the ticket, your QR stops working.', [
                  { text: 'Not now', style: 'cancel' },
                  { text: 'Share link', onPress: () => void share() },
                ])
              : void share(),
          onClose: () => void once(() => seat(ticketsApi(api).closeLink(t.id), 'Couldn’t turn the link off'))(),
        }
      : undefined;
  return (
    <TicketView
      t={{
        e: toEvent(t.event), host: toHost(t.event.host), now, qr: t.qr, code: t.code, count: admits(t), tier: t.ticketType.name,
        status: statusText(t), seats, names: who.names, onNames: who.edit ? () => router.push(`/names/${t.id}`) : undefined, cancelLabel,
        answers: told.answers, onAnswers: told.edit ? () => router.push(`/answers/${t.id}`) : undefined, checkIn: checkInLine(t), went: wentOn(t, now), online: t.onlineLink, point: t.event.place,
        paid: t.paid ? formatPrice(t.paid.amountPaise) : wasPaid(t) || t.ticketType.pricePaise > 0 ? undefined : 'Free', ask: line ? { line, answer: t.refundAsk!.answer } : undefined,
        team: t.team
          ? {
              name: t.team.name, rows: teamRows(t), note: Date.parse(t.event.endsAt) > now ? teamNote(t.team) : '',
              onRename: canRenameTeam(t, now) ? () => router.push(`/names/${t.id}`) : undefined,
            }
          : undefined,
        onCancel: can.cancel ? cancel : undefined, onRefund: can.full || can.refund ? () => router.push(`/refund/${t.id}`) : undefined,
        fullUntil: can.full ? indiaWhen(t.changeRefund!.until) : undefined,
      }}
    />
  );
}

const TakeBack = ({ k, busy }: { k: Seats['claims'][number]; busy: boolean }) =>
  k.in ? <Text style={styles.label}>In</Text> : <Pill label="Take back" size="small" disabled={busy} onPress={k.onTakeBack} accessibilityLabel={`Take the seat back from ${k.name}`} />;

// Who has a seat off this booking, each with Take back until they're in, and the link while it's open.
function SharedSeats({ s }: { s: Seats }) {
  return (
    <Block title={s.claims.length || !s.whole ? 'Shared seats' : 'Passing it on'}>
      <View style={styles.seats}>
        {s.claims.map((k) => (
          <View key={k.id} style={styles.seat}>
            <Text style={[styles.name, styles.grow]} numberOfLines={1}>{k.name}</Text>
            <TakeBack k={k} busy={s.busy} />
          </View>
        ))}
        {s.open && (
          <>
            <Text style={styles.label}>
              {s.whole ? 'Whoever opens your link first gets this ticket.' : <Figures text={`${s.left} ${s.left === 1 ? 'seat' : 'seats'} left to claim with your link.`} />}
            </Text>
            <View style={[styles.actions, styles.start]}>
              <Pill label="Share link" size="small" disabled={s.busy} onPress={s.onShare} />
              <Pill label="Turn off link" size="small" disabled={s.busy} onPress={s.onClose} />
            </View>
          </>
        )}
      </View>
    </Block>
  );
}

// A hackathon's team (APP23): who's on it, its lead first, and what it still needs. Its lead takes a seat back, invites
// with the claim link and changes the name.
function YourTeam({ team, s }: { team: NonNullable<Shown['team']>; s?: Seats }) {
  return (
    <Block title="Your team">
      <View style={styles.seats}>
        {team.rows.map((r, i) => {
          const k = r.id && s?.claims.find((c) => c.id === r.id);
          return (
            <View key={r.id ?? i} style={styles.seat}>
              <Text style={[styles.name, styles.grow]} numberOfLines={1}>{r.name}</Text>
              {k ? <TakeBack k={k} busy={s!.busy} /> : !!r.tag && <Text style={styles.label}>{r.tag}</Text>}
            </View>
          );
        })}
        {!!team.note && <Text style={styles.label}><Figures text={team.note} /></Text>}
        {(!!s?.left || team.onRename) && (
          <View style={[styles.actions, styles.start]}>
            {!!s?.left && <Pill label="Invite teammates" size="small" disabled={s.busy} onPress={s.onShare} />}
            {s?.open && <Pill label="Turn off link" size="small" disabled={s.busy} onPress={s.onClose} />}
            {team.onRename && <Pill label="Change name" size="small" onPress={team.onRename} accessibilityLabel="Change your team’s name" />}
          </View>
        )}
      </View>
    </Block>
  );
}

// Who the booker is bringing to a fest, by name.
function ComingWithYou({ names, onEdit }: { names: string[]; onEdit?: () => void }) {
  return (
    <Block title="Coming with you">
      <View style={styles.seats}>
        {names.map((n, i) => (
          <Text key={i} style={styles.name}>{n}</Text>
        ))}
        {onEdit && (
          <View style={[styles.actions, styles.start]}>
            <Pill label="Edit" size="small" onPress={onEdit} accessibilityLabel="Edit names" />
          </View>
        )}
      </View>
    </Block>
  );
}

// What the booker told the host, each answer over what was asked; before any, a way to answer.
function YourAnswers({ answers, host, onEdit }: { answers: Answer[]; host: string; onEdit?: () => void }) {
  return (
    <Block title="Your answers">
      <View style={styles.seats}>
        {answers.map((a) => (
          <View key={a.q} style={styles.told} accessible accessibilityLabel={`${a.ask} ${answerSaid(a.answer)}`}>
            <Text style={styles.name}>{answerSaid(a.answer)}</Text>
            <Text style={styles.answer}>{a.ask}</Text>
          </View>
        ))}
        {!answers.length && <Text style={styles.label}>Not answered yet.</Text>}
        {onEdit && (
          <View style={[styles.actions, styles.start]}>
            <Pill label={answers.length ? 'Edit' : 'Answer'} size="small" onPress={onEdit} accessibilityLabel={answers.length ? 'Edit your answers' : `Answer ${host}’s questions`} />
          </View>
        )}
      </View>
    </Block>
  );
}

function TicketView({ t }: { t: Shown }) {
  const { size, row } = useActions();
  const holder = useSession()?.me.name;
  const { e, host, now } = t;
  const live = !!t.qr && !!t.code;
  const ahead = live && Date.parse(e.endsAt ?? e.startsAt) > now; // its event isn't over
  useBright(ahead);
  // The host's newest announcement sits on top (Notifications doc: a host announcement opens "the ticket, with the
  // announcement on top").
  const news = useAnnouncement(e.id);
  const place = [e.venue.name, e.venue.address].filter(Boolean).join(', ');
  const when = ahead ? ticketLabel(e.startsAt, now) : e.when; // over or cancelled: its date, not "On now"

  return (
    <TicketPage
      face={{
        qr: t.qr, code: t.code, gives: <>Admits <Text style={styles.num}>{t.count}</Text>{t.team && ` · ${t.team.name}`}</>, checkIn: t.checkIn, status: t.status,
        picture: <Poster media={e.poster} width={60} label={e.title} />, host: host.name, title: e.title, when, area: e.area,
        soon: live && !t.checkIn && Date.parse(e.startsAt) > now,
        label: `${e.title} by ${host.name}, ${when}, ${e.area}`, hint: 'Opens the event', onPress: () => router.push(`/event/${e.slug}`),
      }}
      said={
        <>
          {news && <HostSays host={host} text={news.text} line={<>{host.name} · <Text style={styles.num}>{dayLabel(news.at, now)}, {timeLabel(news.at)}</Text></>} />}
          {t.went && <LovedSays event={e} host={host} />}
        </>
      }>
      <FactCard flush>
        <Detail label="Ticket" value={t.tier} />
        {!!holder && <Detail label="Holder" value={holder} />}
        {!!e.venue.name && <Detail label="Venue" value={e.venue.name} />}
        {t.paid && <Detail label="Paid" value={t.paid} />}
        {t.fullUntil && <Detail label="Full refund" value={`Until ${t.fullUntil}`} />}
        {t.ask && (
          <View style={styles.asked}>
            <Detail label="Refund" value={t.ask.line} />
            {!!t.ask.answer && <Text style={styles.answer} accessibilityLabel={`Their answer: ${t.ask.answer}`}>{t.ask.answer}</Text>}
          </View>
        )}
      </FactCard>

      <View style={row}>
        <Pill label="Add to calendar" size={size} onPress={() => openLink(calendarLink({ title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, place }))} />
        {!!e.venue.address && <Pill label="Directions" size={size} onPress={() => openLink(mapsUrl(place))} />}
        {!!e.venue.address && ahead && (
          <Pill label="Book a cab" size={size} onPress={() => openLink(cabLink({ ...e.venue, lat: t.point?.lat, lng: t.point?.lng }))} />
        )}
        <Pill label="Share" size={size} onPress={() => Share.share({ message: `I’m going to ${agedTitle(e)}, ${e.when}. ${WEB}/event/${e.slug}` })} />
        {!t.team && t.seats && t.seats.left > 0 && !t.seats.open && <Pill label={t.seats.whole ? 'Pass on' : 'Share a seat'} size={size} disabled={t.seats.busy} onPress={t.seats.onShare} />}
        {t.online && <Pill label="Join online" size={size} onPress={() => openLink(t.online!)} />}
      </View>

      {t.team && <YourTeam team={t.team} s={t.seats} />}
      {!t.team && t.seats && (t.seats.open || t.seats.claims.length > 0) && <SharedSeats s={t.seats} />}

      {t.names.length > 0 && <ComingWithYou names={t.names} onEdit={t.onNames} />}

      {(t.answers.length > 0 || t.onAnswers) && <YourAnswers answers={t.answers} host={host.name} onEdit={t.onAnswers} />}

      {(t.onRefund || t.onCancel) && (
        <LastPill>
          {t.onRefund ? <Pill label={t.fullUntil ? 'Get a full refund' : 'Ask for a refund'} size="wide" onPress={t.onRefund} /> : <Pill label={t.cancelLabel} size="wide" onPress={t.onCancel} />}
        </LastPill>
      )}
    </TicketPage>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  num: { ...figures }, // a count, date, time or price inside a line of words
  label: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  asked: { gap: 4 },
  told: { gap: 2 },
  answer: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.small },
  start: { justifyContent: 'flex-start' },
  seats: { gap: 16 },
  seat: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontFamily: font.title, fontSize: 16, lineHeight: 21, color: color.text },
});
