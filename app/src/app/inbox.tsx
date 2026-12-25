// Notifications, the inbox (Notifications doc, "The inbox and where each message opens"), from the bell in Home's
// header. The owner picked the Rows take on 19 Nov 2026 (https://claude.ai/artifact/4H6dp7ssrQbNXCJ4kSBj2b): Home's feed
// rows, a heading per day, newest first, the last 180 days (the API keeps them). The new look is the owner's of 24 Dec
// 2026: each row is the event's poster, the host's logo or Orbit's orb; the message; then what it is and the time (the
// sender's name only for screen readers); a Lilac dot until it's opened. A tap marks it read and opens its own screen
// (src/inbox.ts); one with no screen of its own shows the whole message in place. The title is in the bar beside Back,
// with Mark all read and a gear for Settings (Account › Notifications) at its right; with nothing in it, the outline of
// the rows that will be there. It fills even with push off.
// The messages are the API's (src/inboxStore.ts): read again on opening and on a pull, the next 30 near the end.
import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Pill, SignInNote } from '../account/kit';
import { DARK_TINT } from '../glass';
import { inboxDays, timeLabel } from '../inbox';
import { loadInbox, loadMore, markRead, type Message, useInbox, useUnread } from '../inboxStore';
import { ORB } from '../orbitSays';
import { markOf } from '../hosts';
import { ColumnPage } from '../page';
import { CircleButton, Monogram, Poster, Section } from '../rows';
import { useSignedIn } from '../session';
import { color, figures, font, space, stoneAt } from '../theme';

const PICTURE = 44; // a logo or the orb; a poster is that wide at 3:4
const DAYS_APART = 40; // between days, as Home's sections (owner, 19 Nov 2026: "add proper gaps b/w sections")

export default function Inbox() {
  const signedIn = useSignedIn();
  const { messages, loaded, more } = useInbox();
  const unread = useUnread(); // the API's count: pages not read in yet count too
  const [shown, setShown] = useState<string | null>(null); // a message with no screen, opened in place
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now); // the day headings', taken again each time the inbox comes into view
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      void loadInbox();
    }, []),
  );
  const refresh = () => {
    setRefreshing(true);
    void loadInbox().finally(() => setRefreshing(false));
  };
  if (!signedIn)
    return (
      <ColumnPage title="Notifications">
        <SignInNote>Sign in to see your notifications.</SignInNote>
      </ColumnPage>
    );

  const days = inboxDays(messages, now);
  const open = (m: Message) => {
    if (m.unread) markRead([m.id]);
    if (m.href) router.push(m.href as Href);
    else setShown(shown === m.id ? null : m.id); // a second tap folds it again
  };

  return (
    <ColumnPage
      title="Notifications"
      refresh={{ refreshing, onRefresh: refresh }}
      onEnd={more ? () => void loadMore() : undefined}
      bar={
        <View style={styles.bar}>
          {unread && <Pill label="Mark all read" size="small" onPress={() => markRead()} />}
          <CircleButton icon="gear" label="Notification settings" tint={DARK_TINT} onPress={() => router.push('/account/notifications')} />
        </View>
      }>
      {days.length === 0 ? (
        loaded && <Empty />
      ) : (
        days.map((d, i) => (
          <View key={d.day}>
            <Section title={d.day} top={i ? DAYS_APART : space.big} />
            <View style={styles.rows}>
              {d.items.map((m) => (
                <MessageRow key={m.id} m={m} whole={shown === m.id} onPress={() => open(m)} />
              ))}
            </View>
          </View>
        ))
      )}
    </ColumnPage>
  );
}

function MessageRow({ m, whole, onPress }: { m: Message; whole: boolean; onPress: () => void }) {
  const at = timeLabel(m.at);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={m.href ? undefined : { expanded: whole }}
      accessibilityLabel={`${m.unread ? 'New. ' : ''}${m.from}, ${m.kind}. ${m.text} ${at}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Picture of={m.picture} />
      <View style={styles.lines}>
        <Text style={[styles.text, !m.unread && styles.readText]} numberOfLines={whole ? undefined : 2}>
          {m.text}
        </Text>
        {/* The time never gives way to a long kind. */}
        <View style={styles.meta}>
          <Text style={[styles.kind, styles.shrink]} numberOfLines={1}>
            {m.kind}
          </Text>
          <Text style={styles.kind}>
            {' · '}
            <Text style={styles.time}>{at}</Text>
          </Text>
        </View>
      </View>
      <View style={styles.side}>{m.unread && <View style={styles.dot} />}</View>
    </Pressable>
  );
}

// Nothing yet, drawn as the outline of what will be there.
function Empty() {
  return (
    <View style={styles.empty}>
      <View style={styles.ghosts} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {GHOSTS.map(([width, opacity]) => (
          <View key={width} style={[styles.row, { opacity }]}>
            <View style={styles.ghostPicture} />
            <View style={styles.ghostLines}>
              <View style={[styles.ghostLine, { width }]} />
              <View style={[styles.ghostLine, styles.ghostKind, { width: width - 56 }]} />
            </View>
          </View>
        ))}
      </View>
      <Text style={styles.emptyTitle} accessibilityRole="header">
        Nothing here yet
      </Text>
      <Text style={styles.aside}>all quiet</Text>
    </View>
  );
}
const GHOSTS = [
  [168, 1],
  [140, 0.6],
  [156, 0.3],
] as const; // each row's width and how faint it is

// The API's picture (me-notifications.ts): the event's 3:4 poster, the host's 1:1 mark, or Orbit's orb for a message
// from Orbit (or about something no longer public).
// ponytail: a host draws as its monogram, as on its own page, until real logos are drawn there too.
function Picture({ of }: { of: Message['picture'] }) {
  if (of && 'event' in of) return <Poster media={{ source: { uri: of.event.poster }, ratio: '3:4' }} width={PICTURE} label={of.event.title} />;
  if (of && 'host' in of) return <Monogram mark={markOf(of.host)} size={PICTURE} />;
  return <Image source={ORB} style={styles.orb} accessibilityIgnoresInvertColors />;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  rows: { marginHorizontal: 20, gap: 20 }, // Home's feed rows: no rules between them, 20 apart
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pressed: { opacity: 0.7 },
  lines: { flex: 1, minWidth: 0, gap: 2 },
  text: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  readText: { color: stoneAt(0.82) },
  kind: { fontFamily: font.medium, fontSize: 12, lineHeight: 16, color: color.secondary },
  meta: { flexDirection: 'row' },
  shrink: { flexShrink: 1 },
  time: { ...figures },
  side: { width: 12, alignItems: 'center' },
  dot: { width: 8, height: 8, borderCurve: 'continuous', borderRadius: 4, backgroundColor: color.accent }, // unread: a dot, never accent text
  orb: { width: PICTURE, height: PICTURE, borderCurve: 'continuous', borderRadius: PICTURE / 2 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, paddingHorizontal: 20, paddingBottom: space.big },
  ghosts: { width: 230, gap: 20 },
  ghostPicture: { width: PICTURE, height: PICTURE, borderRadius: PICTURE / 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: stoneAt(0.42) },
  ghostLines: { gap: 10 },
  ghostLine: { height: 8, borderRadius: 4, backgroundColor: stoneAt(0.14) },
  ghostKind: { backgroundColor: stoneAt(0.1) },
  emptyTitle: { marginTop: space.small, fontFamily: font.headline, fontSize: 24, lineHeight: 30, color: color.text, textAlign: 'center' },
  aside: { marginTop: -14, fontFamily: font.script, fontSize: 34, color: color.secondary }, // no lineHeight: it would clip the script
});
