// Each host app's Inbox (Play Partner's NewInbox and NewDeskInbox, plan NB28 PLAY13; Event Partner and Crew the same),
// from the round Inbox button. Back beside the title, Mark all read while anything is new, Settings (which messages push
// and email: notifications.tsx). A heading per India day, newest first, the last 180 days; each row is the venue's or
// host's mark (Play Partner's venue square; Event Partner's host circle, its logo when it has one, per the Event
// Partner canvas Inbox board), an event's 3:4 poster tile or Orbit's orb; the API's words, who it's from and what it is, the time, and a Lilac
// dot until it's read. The Inbox draws what GET /me/inbox sends (src/launch/inboxStore.ts): who hears what, Desk's money
// kept out, is the API's, by role. A tap marks it read and opens what it's about where this app has a screen for it
// (notices.ts pushHref): in Event Partner, on one of the account's own hosts, picked first so the tabs show it; the rest
// stay here. Event Partner's board has no Settings pill: its Admins have Notifications in the Host tab (settingsPill).
// ponytail: a ScrollView suits the first page of 30; a SectionList when more pages load.
import { useAmounts } from '@orbit/mobile/amounts';
import { ORB } from '@orbit/mobile/orbitSays';
import { Header, Pill, Section, layout, styles as ui } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, radius } from '@orbit/mobile/theme';
import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { adminHosts, pickHost } from '../launch/host';
import { type Look, type Message, inboxDays, rowLook, settingsPill, timeLabel } from '../launch/inbox';
import { markRead, refreshInbox, useInbox } from '../launch/inboxStore';
import { Monogram } from '../launch/ui';
import { tapTarget } from '../notices';
import { useSession } from '../session';
import { thisApp } from '../variant';

const PICTURE = 44;

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Inbox() {
  const insets = useSafeAreaInsets();
  const { loaded, messages, unread, error } = useInbox();
  const session = useSession();
  const me = session?.me.id;
  const admin = !!session && adminHosts(session.me).length > 0;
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
            {settingsPill(thisApp.word, admin) && <Pill label="Settings" onPress={() => router.push('/notifications')} />}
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
  const me = useSession()?.me;
  const { seen, said } = useAmounts();
  const at = timeLabel(m.at);
  const look = rowLook(thisApp.word, m);
  const who = `${m.from} · ${look.word}`;
  return (
    <Pressable
      onPress={() => {
        markRead([m.id]);
        const to = tapTarget(thisApp.word, m.opens, me ? adminHosts(me).map((h) => h.id) : []);
        if (to.href === '/inbox') return;
        if (to.host) pickHost(to.host); // the message's host, not the one last picked
        if (to.dismiss) router.dismissTo(to.href as Href);
        else router.push(to.href as Href);
      }}
      accessibilityRole="button"
      accessibilityLabel={said(`${m.read ? '' : 'New. '}${m.text}. ${who}. ${at}`)}
      accessibilityHint={m.read ? undefined : 'Marks it read'}
      style={({ pressed }) => [styles.row, pressed && ui.pressed]}
    >
      <Picture of={look.picture} />
      <View style={styles.lines}>
        <Text style={[styles.text, !m.read && styles.unread]}>{seen(m.text)}</Text>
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

// As rowLook says: an event's poster tile, the host's circle with its logo or monogram (Event Partner), the venue's or
// host's square (Play Partner, Crew), else Orbit's orb.
function Picture({ of }: { of: Look }) {
  if ('poster' in of)
    return (
      <View style={styles.picture}>
        <Image source={{ uri: of.poster }} style={styles.poster} accessibilityIgnoresInvertColors />
      </View>
    );
  if ('square' in of) return <Monogram host={of.square} size={PICTURE} />;
  if ('circle' in of)
    return (
      <View style={styles.circle}>
        {of.logo ? <Image source={{ uri: of.logo }} style={styles.orb} accessibilityIgnoresInvertColors /> : <Monogram host={of.circle} size={PICTURE} />}
      </View>
    );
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
  circle: { width: PICTURE, height: PICTURE, borderRadius: PICTURE / 2, overflow: 'hidden' }, // the host's mark, clipped round
  picture: { width: PICTURE, height: PICTURE, alignItems: 'center', justifyContent: 'center' },
  poster: { width: (PICTURE * 3) / 4, height: PICTURE, borderRadius: radius.md }, // 3:4, 6px corners
  failed: { marginTop: layout.block, paddingHorizontal: layout.side },
  empty: { marginTop: layout.block, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.secondary },
  skeletonDay: { marginTop: layout.section, marginBottom: layout.heading, marginHorizontal: layout.side },
});
