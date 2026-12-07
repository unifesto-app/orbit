import type { InboxPage, InboxRow } from '@orbit/contract';
import { ORB } from '@orbit/mobile/orbitSays';
import { color, font, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../../../account';
import { fromLine, inboxDays, markedRead, timeLabel } from '../../../inbox';
import { api } from '../../../session';
import { Header, MEDIUM, Pill, layout, styles as ui } from '../../../ui';

type Box = { items: InboxRow[]; unread: number; next: string | null };
const FACE = 44;

// Notifications (hq-canvas/Notifications.dc.html), from the bell on Home: HQ's inbox (GET /me/inbox?app=hq), newest
// first under India days, 30 a page, the next page when the list's end shows. Read on opening and on a pull; a pull
// takes the first page again and drops older pages read in. A tap or Mark all read marks rows read here at once and
// tells the API (POST /me/inbox/read); a failed call is put right by the next read. Rows open nothing yet.
export default function Notifications() {
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<Box | null>(null);
  const [failed, setFailed] = useState(false); // the last first-page read
  const [pulled, setPulled] = useState(false);
  const [now, setNow] = useState(Date.now); // the day headings', taken with each first page
  const epoch = useRef(0); // bumped by each first-page read, so a next page asked before it is dropped
  const more = useRef(false); // a next page's read under way

  const load = useCallback(async () => {
    const at = ++epoch.current;
    const r = await api.authed<InboxPage>('GET', '/me/inbox?app=hq');
    if (at !== epoch.current) return;
    setFailed(!r.ok);
    if (r.ok) {
      setBox(r.data);
      setNow(Date.now());
    }
  }, []);
  useEffect(() => void load(), [load]);

  const refresh = () => {
    setPulled(true);
    void load().finally(() => setPulled(false));
  };
  const loadMore = async () => {
    if (!box?.next || more.current) return;
    more.current = true;
    const at = epoch.current;
    const r = await api.authed<InboxPage>('GET', `/me/inbox?app=hq&before=${encodeURIComponent(box.next)}`);
    more.current = false;
    if (!r.ok || at !== epoch.current) return; // failed: the list's end asks again
    setBox((b) => {
      if (!b) return b;
      const ids = new Set(b.items.map((x) => x.id));
      return { items: [...b.items, ...r.data.items.filter((x) => !ids.has(x.id))], next: r.data.next, unread: r.data.unread };
    });
  };
  const markRead = (ids?: string[]) => {
    setBox((b) => b && { ...b, ...markedRead(b.items, b.unread, ids) });
    void api.authed('POST', '/me/inbox/read', { app: 'hq', ...(ids && { ids }) });
  };

  const sections = box ? inboxDays(box.items, now).map((d) => ({ title: d.day, data: d.items })) : [];
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const header = (
    <>
      <Header title="Notifications" onBack={back} right={box && box.unread > 0 ? <Pill label="Mark all read" onPress={() => markRead()} /> : undefined} />
      {!box &&
        (failed && !pulled ? (
          <View style={s.state}>
            <Text style={s.stateText}>Couldn’t load your notifications.</Text>
            <Pill label="Try again" onPress={refresh} />
          </View>
        ) : (
          <View style={s.state}>
            <ActivityIndicator color={color.secondary} />
          </View>
        ))}
      {box && failed && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
      {box?.items.length === 0 && <Text style={[ui.note, s.empty]}>Nothing here yet.</Text>}
    </>
  );

  return (
    <SectionList
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      sections={sections}
      keyExtractor={(x) => x.id}
      ListHeaderComponent={header}
      renderSectionHeader={({ section }) => (
        <Text style={[ui.h2, section === sections[0] && s.first]} accessibilityRole="header">
          {section.title}
        </Text>
      )}
      renderItem={({ item }) => <Row row={item} onPress={() => !item.read && markRead([item.id])} />}
      ItemSeparatorComponent={Gap}
      stickySectionHeadersEnabled={false}
      onEndReached={() => void loadMore()}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={color.secondary} />}
    />
  );
}

const Gap = () => <View style={s.gap} />;

function Row({ row, onPress }: { row: InboxRow; onPress: () => void }) {
  const unread = !row.read;
  const from = fromLine(row);
  const at = timeLabel(row.at);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'Unread. ' : ''}${row.text} ${from}, ${at}`}
      style={({ pressed }) => [s.row, pressed && ui.pressed]}
    >
      {row.from === 'Orbit' ? (
        <Image source={ORB} style={s.face} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[s.face, s.initials]}>
          <Text style={s.initialsText}>{initials(row.from)}</Text>
        </View>
      )}
      <View style={s.lines}>
        <Text style={[s.text, unread && s.unread]}>{row.text}</Text>
        <Text style={s.from} numberOfLines={1}>
          {from}
        </Text>
      </View>
      <View style={s.side}>
        <Text style={s.time}>{at}</Text>
        {unread && <View style={s.dot} />}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  state: { marginTop: layout.block, marginHorizontal: layout.side, minHeight: 120, justifyContent: 'center', alignItems: 'center', gap: layout.heading },
  stateText: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  empty: { marginTop: layout.block },
  first: { marginTop: layout.block }, // the first day sits a block below the title, the rest a section apart
  gap: { height: layout.block },
  row: { paddingHorizontal: layout.side, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  face: { width: FACE, height: FACE, borderRadius: FACE / 2 },
  initials: { backgroundColor: color.fill, justifyContent: 'center', alignItems: 'center' },
  initialsText: { fontFamily: MEDIUM, fontSize: 15, color: color.text },
  lines: { flex: 1, minWidth: 0, gap: 4 },
  text: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.text },
  unread: { fontFamily: font.medium },
  from: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  side: { paddingTop: 1, alignItems: 'flex-end', gap: space.small },
  time: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.accent },
});
