// inRoom (inRoom flow; owner, 19 Nov 2026: "After-check-in bits"): a meetup's room, for people let in at the door.
// Being let in doesn't put you in it: you tap Join, and nobody sees you till you do (inRoom 3). In the room, everyone
// who joined, each with Ask to connect; a yes swaps the ways to reach each other, and there's never a chat. It stays
// open a week after the meetup (inRoom 7). Opened from the meetup's page and Home's Thanks for coming.
// Since 27 Nov 2026 (R3) a real meetup's room is the API's (src/rooms.ts): its six states, the join card (a line and
// one to three ways to reach you; name and photo are the account's), asks, the swap once accepted, Host marks and
// Block. The old mock's meetups keep the phone-only room below.
// The new look is the owner's of 24 Dec 2026: inRoom in the bar beside Back, the meetup and its date under it, Orbit saying
// what the room is with Join the room as your answer, and everyone in it as plain rows, each with what you can do under
// their line and Report and Block in the ⋯ at the right.
import { type Me, ROOM_LINE_MAX, ROOM_REACH_MAX, type RoomCard, type RoomMember, type RoomView } from '@orbit/contract';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { past as history } from '../../account/data';
import { Chips, Field, Pill } from '../../account/kit';
import { Photo } from '../../account/profile';
import type { Result } from '../../api';
import { dayLabel } from '../../booking';
import { meetups } from '../../kinds';
import type { Person } from '../../events';
import { useLoad } from '../../load';
import { events, now, people } from '../../mock';
import { OrbitSays } from '../../orbitSays';
import { ColumnPage } from '../../page';
import { actionOf, cardOf, isNumber, keyboardOf, pickChip, REACH_CHIPS, rowChip, type ReachRow, roomSays, roomsApi } from '../../rooms';
import { Failed, MenuButton, Monogram, NotFound, SECTION, Section, Tag, Waiting } from '../../rows';
import { api, askToConnect, needsAccount, real, setInRoom, useAsked, useInRoom, useLetIn, useSession, useViewer } from '../../session';
import { color, figures, font, space } from '../../theme';

const PHOTO = 44; // as the event page's people

const OPEN_FOR = 3 * 3_600_000 + 7 * 86_400_000; // the meetup (about three hours) and a week after

export default function Room() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return real(slug) ? <LiveRoom eventId={slug} /> : <MockRoom slug={slug} />;
}

// The old mock's meetups, on this phone only (as before R3).
function MockRoom({ slug }: { slug: string }) {
  const viewer = useViewer();
  const joined = useInRoom(slug);
  const atDoor = useLetIn(slug); // a real event: your ticket was checked in
  const e = events.find((x) => x.id === slug);
  if (!e || !meetups[e.id]?.inRoom) return <NotFound what="room" />;
  const letIn = viewer.signedIn && (real(e.id) ? atDoor : history.some((h) => h.eventId === e.id && h.status === 'Went'));
  const open = now < Date.parse(e.startsAt) + OPEN_FOR;
  // ponytail: the mock's people stand in for whoever joined.
  const here = people.slice(0, 5);

  return (
    <ColumnPage title="inRoom">
      <Text style={styles.sub}>
        {e.title} · <Text style={styles.num}>{e.when}</Text>
      </Text>
      {!letIn ? (
        <OrbitSays ink top={SECTION} text="The room opens at the door: once your ticket is checked in, you can join." />
      ) : !open ? (
        <OrbitSays ink top={SECTION} text="This room has closed. Rooms stay open a week after the meetup." />
      ) : !joined ? (
        <OrbitSays
          ink
          top={SECTION}
          text="Join to see who else was here, and let them see you. Ask anyone to connect: if they say yes, you swap the ways to reach each other. There’s no chat."
          answers={[{ label: 'Join the room', onPress: () => setInRoom(e.id, true) }]}
        />
      ) : (
        <>
          <Section top={SECTION} title={`Here · ${here.length + 1}`} />
          <View style={styles.people}>
            {/* You first, in your own circle (Ink, as the profile's). */}
            <View style={styles.row}>
              <Monogram mark={{ initials: viewer.initial ?? 'Y', bg: color.fill, fg: color.text }} size={PHOTO} round />
              <View style={styles.grow}>
                <Text style={styles.name}>You</Text>
                <Text style={styles.meta}>Others in the room can see you now</Text>
              </View>
            </View>
            {here.map((p) => (
              <Member key={p.id} eventId={e.id} person={p} />
            ))}
          </View>
          <View style={styles.leave}>
            <Pill label="Leave the room" size="wide" muted onPress={() => setInRoom(e.id, false)} />
          </View>
        </>
      )}
    </ColumnPage>
  );
}

// One person in the room, a plain row like the event page's people, with Ask to connect (Asked once sent).
function Member({ eventId, person: p }: { eventId: string; person: Person }) {
  const asked = useAsked(eventId, p.id);
  return (
    <View style={styles.row}>
      <Monogram mark={p} size={PHOTO} round />
      <View style={styles.grow}>
        <Text style={styles.name} numberOfLines={1}>
          {p.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {p.headline}
        </Text>
        <View style={styles.pills}>
          <Pill
            label={asked ? 'Asked' : 'Ask to connect'}
            size="small"
            muted={asked}
            onPress={asked ? undefined : () => askToConnect(eventId, p.id)}
            accessibilityLabel={asked ? `Asked ${p.name}` : `Ask ${p.name} to connect`}
          />
        </View>
      </View>
    </View>
  );
}

// A real meetup's room, read from the API each visit and again after every tap (the answer is the room as it is now).
// Signed out, sign in first. A refusal (the 429 daily cap, a 409, a 403 with the room's new state) shows the API's own
// words, then the room is read again.
function LiveRoom({ eventId }: { eventId: string }) {
  const me = useSession()?.me;
  // A failure comes back as a fresh object each time (the API hands out shared OFFLINE / BROKEN ones), so every read that
  // lands changes `room` and `seen` below lets go of busy, even after two failures alike.
  const room = useLoad(me ? `room|${me.id}|${eventId}` : null, () => roomsApi(api).get(eventId).then((r) => (r.ok ? r : { ...r, error: { ...r.error } })));
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  // Busy from the tap until the room is read again, so a second tap can't answer the same ask twice.
  const [seen, setSeen] = useState<unknown[]>([room.data, room.error]);
  if (seen[0] !== room.data || seen[1] !== room.error) {
    setSeen([room.data, room.error]);
    setBusy(false);
  }

  if (me && room.status === 404) return <NotFound what="room" />;
  if (me && !room.data) return room.error ? <Failed message={room.error.message} retry={room.reload} /> : <Waiting />;
  const v = room.data;

  async function act(failed: string, run: () => Promise<Result<unknown>>) {
    setBusy(true);
    const r = await run();
    if (!r.ok) Alert.alert(failed, r.error.message);
    room.reload();
    return r.ok;
  }
  const rooms = roomsApi(api);
  const putCard = async (card: RoomCard) => {
    if (await act('Couldn’t save your card', () => rooms.putCard(eventId, card))) setEditing(false);
  };
  const block = (m: RoomMember) =>
    Alert.alert(`Block ${m.name}?`, 'You won’t see each other in any room on Orbit again. If you’re connected, you both lose how to reach each other, and any asks between you go. Orbit’s team is told.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => void act('Couldn’t block them', () => rooms.block(eventId, m.id)) },
    ]);
  // The person's room is the event; the API finds who they are from their room_members id (contract/src/reports.ts).
  const report = (m: RoomMember) => router.push({ pathname: '/report', params: { event: eventId, member: m.id, name: m.name } });
  const says = v && roomSays(v.state, v.members.length);

  return (
    <ColumnPage title="inRoom">
      {v && (
        <Text style={styles.sub}>
          {v.event.title} · <Text style={styles.num}>{dayLabel(Date.parse(v.event.startsAt))}</Text>
        </Text>
      )}
      {!me || !v ? (
        <OrbitSays ink top={SECTION} text="Sign in to see the room." answers={[{ label: 'Sign in', onPress: () => needsAccount() }]} />
      ) : (
        <>
          {/* A read after a tap failed: what's below may be out of date, so say so. */}
          {room.error && (
            <OrbitSays ink top={SECTION} text={`Couldn’t refresh the room, so this may be out of date. ${room.error.message}`} answers={[{ label: 'Try again', onPress: room.reload }]} />
          )}
          {says && <OrbitSays ink top={SECTION} text={says} />}
          {v.state === 'door' && <CardForm me={me} card={v.me} submit="Join the room" busy={busy} onSubmit={putCard} />}
          {v.state === 'in' && v.me && (
            <>
              <Section top={SECTION} title={`Here · ${v.members.length + 1}`} />
              {editing ? (
                <CardForm me={me} card={v.me} submit="Save card" busy={busy} onSubmit={putCard} onCancel={() => setEditing(false)} />
              ) : (
                <View style={styles.people}>
                  <View style={styles.row}>
                    <Photo me={me} size={PHOTO} />
                    <View style={styles.grow}>
                      <Text style={styles.name}>You</Text>
                      <Text style={styles.meta}>{v.me.line}</Text>
                      <Reach reach={v.me.reach} />
                      <View style={styles.pills}>
                        <Pill label="Edit card" size="small" disabled={busy} onPress={() => setEditing(true)} />
                        <Pill label="Leave the room" size="small" muted disabled={busy} onPress={() => void act('Couldn’t leave the room', () => rooms.leave(eventId))} />
                      </View>
                    </View>
                  </View>
                </View>
              )}
              <View style={[styles.people, styles.others]}>
                {v.members.map((m) => (
                  <LiveMember
                    key={m.id}
                    member={m}
                    busy={busy}
                    onAsk={() => void act('Couldn’t ask', () => rooms.ask(eventId, m.id))}
                    onAnswer={(yes) => void act('Couldn’t answer', () => (yes ? rooms.accept : rooms.decline)(eventId, m.askId!))}
                    onBlock={() => block(m)}
                    onReport={() => report(m)}
                  />
                ))}
              </View>
            </>
          )}
          {v.state === 'closed' && v.members.length > 0 && (
            <>
              <Section top={SECTION} title={`Connected · ${v.members.length}`} />
              <View style={styles.people}>
                {v.members.map((m) => (
                  <LiveMember key={m.id} member={m} busy={busy} onBlock={() => block(m)} onReport={() => report(m)} />
                ))}
              </View>
            </>
          )}
        </>
      )}
    </ColumnPage>
  );
}

// The join card: your name and photo from your account (change them in Edit profile), a line, and one to three ways to
// reach you, each labelled Phone, Email or anything else (Other), shown only to people you connect with.
function CardForm({
  me,
  card,
  submit,
  busy,
  onSubmit,
  onCancel,
}: {
  me: Me;
  card: RoomView['me'];
  submit: string;
  busy: boolean;
  onSubmit: (card: RoomCard) => void;
  onCancel?: () => void;
}) {
  const [line, setLine] = useState(card?.line ?? '');
  const [rows, setRows] = useState<ReachRow[]>(card?.reach.length ? card.reach : [{ label: 'Phone', value: '' }]);
  const [error, setError] = useState<string | null>(null);
  const change = (i: number, row: Partial<ReachRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...row } : r)));
  const send = () => {
    const c = cardOf(line, rows);
    setError('error' in c ? c.error : null);
    if ('card' in c) onSubmit(c.card);
  };
  return (
    <View style={styles.form}>
      <View style={styles.row}>
        <Photo me={me} size={PHOTO} />
        <View style={styles.grow}>
          <Text style={styles.name} numberOfLines={1}>
            {me.name ?? 'You'}
          </Text>
          <Text style={styles.meta}>Your name and photo, from your profile</Text>
        </View>
      </View>
      <Field label="Your line" value={line} onChangeText={setLine} maxLength={ROOM_LINE_MAX} placeholder="What you do, or what you’re here for" />
      {rows.map((r, i) => (
        <View key={i} style={styles.reachRow}>
          <Chips options={REACH_CHIPS} value={rowChip(r)} onChange={(c) => setRows(rows.map((x, j) => (j === i ? pickChip(x, c) : x)))} />
          {rowChip(r) === 'Other' && <Field label="Label" value={r.label} onChangeText={(label) => change(i, { label })} maxLength={24} placeholder="Instagram" />}
          <Field
            label={r.label || 'How to reach you'}
            value={r.value}
            onChangeText={(value) => change(i, { value })}
            num={r.label === 'Phone'}
            keyboardType={keyboardOf(r.label)}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={120}
          />
          {rows.length > 1 && (
            <View style={styles.start}>
              <Pill label="Remove" size="small" muted onPress={() => setRows(rows.filter((_, j) => j !== i))} />
            </View>
          )}
        </View>
      ))}
      {rows.length < ROOM_REACH_MAX && (
        <View style={styles.start}>
          <Pill label="Add a way to reach you" size="small" onPress={() => setRows([...rows, { label: 'Phone', value: '' }])} />
        </View>
      )}
      <Text style={styles.meta}>Only people you connect with see how to reach you.</Text>
      {error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      {/* Wide pills bring their own page margins; the form already has them. */}
      <View style={styles.wide}>
        <Pill label={busy ? 'Saving…' : submit} size="wide" disabled={busy} onPress={send} />
        {onCancel && <Pill label="Cancel" size="wide" muted disabled={busy} onPress={onCancel} />}
      </View>
    </View>
  );
}

// One person in a real room, a plain row like the event page's people: their action from the ask between you (none
// once the room has closed), their reach once you're connected, and Report and Block in the ⋯ (two taps at most: App Store
// guideline 1.2).
function LiveMember({
  member: m,
  busy,
  onAsk,
  onAnswer,
  onBlock,
  onReport,
}: {
  member: RoomMember;
  busy: boolean;
  onAsk?: () => void; // none once the room has closed
  onAnswer?: (yes: boolean) => void;
  onBlock: () => void;
  onReport: () => void;
}) {
  const action = actionOf(m.ask);
  return (
    <View style={styles.row}>
      <Photo me={m} size={PHOTO} />
      <View style={styles.grow}>
        <View style={styles.named}>
          <Text style={[styles.name, styles.shrink]} numberOfLines={1}>
            {m.name}
          </Text>
          {m.host && <Tag text="Host" />}
        </View>
        <Text style={styles.meta}>{m.line}</Text>
        {action === 'reach' && <Reach reach={m.reach} />}
        {onAsk && action !== 'reach' && (
          <View style={styles.pills}>
            {action === 'ask' && <Pill label="Ask to connect" size="small" disabled={busy} onPress={onAsk} accessibilityLabel={`Ask ${m.name} to connect`} />}
            {action === 'asked' && <Pill label="Asked" size="small" muted accessibilityLabel={`Asked ${m.name}`} />}
            {onAnswer && action === 'answer' && m.askId && (
              <>
                <Pill label="Accept" size="small" disabled={busy} onPress={() => onAnswer(true)} accessibilityLabel={`Accept ${m.name}`} />
                <Pill label="Decline" size="small" muted disabled={busy} onPress={() => onAnswer(false)} accessibilityLabel={`Decline ${m.name}`} />
              </>
            )}
          </View>
        )}
      </View>
      <View style={styles.more}>
        <MenuButton
          anchored
          bare
          disabled={busy}
          label={`More for ${m.name}: Report, Block`}
          actions={[
            { label: 'Report', icon: 'report', onPress: onReport },
            { label: 'Block', icon: 'takeOut', onPress: onBlock },
          ]}
        />
      </View>
    </View>
  );
}

function Reach({ reach }: { reach?: readonly { label: string; value: string }[] }) {
  return reach?.map((r, i) => (
    <Text key={i} style={styles.reach} selectable>
      {r.label} · {isNumber(r.value) ? <Text style={styles.num}>{r.value}</Text> : r.value}
    </Text>
  ));
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  sub: { marginHorizontal: 20, marginTop: -4, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  num: { ...figures }, // a date or a phone number inside a line
  people: { marginHorizontal: 20, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  meta: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  leave: { marginHorizontal: 20, marginTop: SECTION },
  // The real room's (R3).
  others: { marginTop: 16 },
  named: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  shrink: { flexShrink: 1 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.small, marginTop: space.small },
  more: { alignSelf: 'flex-start', marginRight: -11 }, // the dots on the column's edge, their 44 round them
  reach: { marginTop: 2, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.text },
  form: { marginHorizontal: 20, marginTop: space.big, gap: 16 },
  start: { alignItems: 'flex-start' }, // a small pill as wide as its words
  wide: { marginHorizontal: -20, gap: space.small },
  reachRow: { gap: space.small },
  error: { fontFamily: font.title, fontSize: 13, lineHeight: 18, color: color.text },
});
