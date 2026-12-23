// Each host app's Inbox (Play Partner's NewInbox and NewDeskInbox, plan NB28 PLAY13; Event Partner and Crew the same),
// from the round Inbox button. Back beside the title, Mark all read while anything is new, Settings (which messages push
// and email: notifications.tsx). A heading per India day, newest first, the last 180 days; each row is the venue's or
// host's square, an event's poster or Orbit's orb; the API's words, who it's from and what it is, the time, and a Lilac
// dot until it's read. The Inbox draws what GET /me/inbox sends (src/launch/inboxStore.ts): who hears what, Desk's money
// kept out, is the API's, by role. A tap marks it read and opens what it's about where this app has a screen for it
// (notices.ts pushHref); the rest stay here.
// ponytail: a ScrollView suits the first page of 30; a SectionList when more pages load.
import { ORB } from '@orbit/mobile/orbitSays';
import { Header, Pill, Section, layout, styles as ui } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font } from '@orbit/mobile/theme';
import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Message, inboxDays, timeLabel } from '../launch/inbox';
import { markRead, refreshInbox, useInbox } from '../launch/inboxStore';
import { Monogram } from '../launch/ui';
import { pushHref } from '../notices';
import { useSession } from '../session';
import { thisApp } from '../variant';

const PICTURE = 44;

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Inbox() {
  const insets = useSafeAreaInsets();
  const { loaded, messages, unread, error } = useInbox();
  const me = useSession()?.me.id;
  const [retrying, setRetrying] = useState(false); // Try again, until the inbox answers: the skeleton shows
  const retry = () => {
    if (!me) return;
    setRetrying(true);
    void refreshInbox(me).finally(() => setRetrying(false));
  };
  useEffect(() => {
    if (me) void refreshInbox(me);
  }, [me]);
  const days = inboxDays(messages, Date.now());

  return (
    <ScrollView style={ui.page} contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + layout.block }}>
      <Header
        title="Inbox"
        onBack={back}
        right={
          <View style={styles.pills}>
            {unread > 0 && <Pill label="Mark all read" onPress={() => markRead()} />}
            <Pill label="Settings" onPress={() => router.push('/notifications')} />
          </View>
        }
      />
      {!loaded || retrying ? (
        <Rows />
      ) : days.length === 0 ? (
        error ? <Failed title="Couldn’t load the inbox" line={error} onRetry={retry} /> : <Text style={styles.empty}>Nothing here yet.</Text>
      ) : (
        <>
          {error && (
            <View style={styles.failed}>
              <FailedLine>{`Couldn’t load the inbox. ${error}`}</FailedLine>
            </View>
          )}
          {days.map((d, i) => (
            <View key={d.day} style={i === 0 && styles.first}>
              <Section title={d.day} />
              <View style={styles.rows}>
                {d.items.map((m) => (
                  <MessageRow key={m.id} m={m} />
                ))}
              </View>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function MessageRow({ m }: { m: Message }) {
  const at = timeLabel(m.at);
  const who = `${m.from} · ${m.kind}`;
  return (
    <Pressable
      onPress={() => {
        markRead([m.id]);
        const to = pushHref(thisApp.word, m.opens);
        if (to !== '/inbox') router.push(to as Href);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${m.read ? '' : 'New. '}${m.text}. ${who}. ${at}`}
      accessibilityHint={m.read ? undefined : 'Marks it read'}
      style={({ pressed }) => [styles.row, pressed && ui.pressed]}
    >
      <Picture of={m.picture} />
      <View style={styles.lines}>
        <Text style={[styles.text, !m.read && styles.unread]}>{m.text}</Text>
        <Text style={styles.who} numberOfLines={1}>
          {who}
        </Text>
      </View>
      <View style={styles.side}>
        <Text style={styles.time}>{at}</Text>
        {!m.read && <View style={styles.dot} />}
      </View>
    </Pressable>
  );
}

// The venue's or host's square (its monogram), else Orbit's orb (an event's poster too, until posters come with the message).
function Picture({ of }: { of: Message['picture'] }) {
  if (of) return <Monogram host={of.host} size={PICTURE} />;
  return <Image source={ORB} style={styles.orb} accessibilityIgnoresInvertColors />;
}

// While the first read is out: a day heading and rows of soft blocks.
function Rows() {
  return (
    <Loading label="Loading the inbox" style={styles.first}>
      <Skeleton width={72} height={22} style={styles.skeletonDay} />
      <View style={styles.rows}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={styles.row}>
            <Skeleton width={PICTURE} height={PICTURE} />
            <View style={styles.lines}>
              <Skeleton width="80%" height={16} />
              <Skeleton width="50%" height={14} />
            </View>
          </View>
        ))}
      </View>
    </Loading>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', gap: 8 },
  first: { marginTop: layout.block - layout.section }, // the first day sits 24 under the header; Section brings 40
  rows: { gap: layout.block },
  row: { paddingHorizontal: layout.side, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  lines: { flex: 1, minWidth: 0, gap: 4 },
  text: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.text },
  unread: { fontFamily: font.label },
  who: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  side: { paddingTop: 1, alignItems: 'flex-end', gap: 8 },
  time: { ...figures, fontSize: 12, lineHeight: 16, color: color.secondary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.accent }, // Lilac, an element, never text
  orb: { width: PICTURE, height: PICTURE, borderRadius: PICTURE / 2 },
  failed: { marginTop: layout.block, paddingHorizontal: layout.side },
  empty: { marginTop: layout.block, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.secondary },
  skeletonDay: { marginTop: layout.section, marginBottom: layout.heading, marginHorizontal: layout.side },
});
