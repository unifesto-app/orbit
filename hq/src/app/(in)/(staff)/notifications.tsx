import type { InboxPage, InboxRow } from '@orbit/contract';
import { ORB } from '@orbit/mobile/orbitSays';
import { Header, MEDIUM, Pill, layout, styles as ui } from '@orbit/mobile/parts';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../../../account';
import { type Box, fromLine, inboxDays, markedRead, type Marks, mergePage, timeLabel } from '../../../inbox';
import { setBadge } from '../../../push';
import { api, refreshMe } from '../../../session';

const FACE = 44;
const PAGE = (before?: string) => `/me/inbox?app=hq${before ? `&before=${encodeURIComponent(before)}` : ''}`;

// Notifications (hq-canvas/Notifications.dc.html), from the bell on Home: HQ's inbox (GET /me/inbox?app=hq), newest
// first under India days, 30 a page, the next page when the list's end shows. Read on opening and on a pull; a pull
// takes the first page again and drops older pages read in. A tap or Mark all read marks rows read here at once and
// tells the API (POST /me/inbox/read); the marks stay laid over every page read after (inbox.ts mergePage). A 404 is
// staff access ended: the account is read again so the staff gate shows No access. Rows open nothing yet.
export default function Notifications() {
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<Box | null>(null);
  const [failed, setFailed] = useState<'no' | 'yes' | 'gone'>('no'); // the last first-page read; gone: a 404
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle'); // the next page
  const [pulled, setPulled] = useState(false);
  const [now, setNow] = useState(Date.now); // the day headings', taken on coming into view and on a pull
  const epoch = useRef(0); // bumped by each first-page read, so a next page asked before it is dropped
  const first = useRef(false); // a first-page read under way: no next page meanwhile, its cursor would be the old list's
  const moreOn = useRef(false); // a next page's read under way
  const marks = useRef<Marks>({ ids: new Set(), allAt: null });

  const load = useCallback(async () => {
    const at = ++epoch.current;
    first.current = true;
    const r = await api.authed<InboxPage>('GET', PAGE());
    if (at !== epoch.current) return;
    first.current = false;
    if (!r.ok && r.status === 404) void refreshMe();
    setFailed(r.ok ? 'no' : r.status === 404 ? 'gone' : 'yes');
    if (r.ok) {
      setBox(mergePage(null, r.data, marks.current));
      setMore('idle');
    }
  }, []);
  useEffect(() => void load(), [load]);
  useFocusEffect(useCallback(() => setNow(Date.now()), []));

  const refresh = () => {
    setPulled(true);
    setNow(Date.now());
    void load().finally(() => setPulled(false));
  };
  const loadMore = async () => {
    if (!box?.next || moreOn.current || first.current) return;
    moreOn.current = true;
    setMore('loading');
    const at = epoch.current;
    const r = await api.authed<InboxPage>('GET', PAGE(box.next));
    moreOn.current = false;
    if (at !== epoch.current) return;
    if (!r.ok && r.status === 404) void refreshMe();
    setMore(r.ok ? 'idle' : 'failed');
    if (r.ok) setBox((b) => b && mergePage(b, r.data, marks.current));
  };
  const markRead = (ids?: string[]) => {
    const m = marks.current;
    if (ids) ids.forEach((id) => m.ids.add(id));
    else {
      // Up to now or the newest row shown, whichever is later, so a phone clock behind the API's still covers them all.
      const newest = box?.items[0]?.at;
      const nowIso = new Date().toISOString();
      m.allAt = newest && Date.parse(newest) > Date.parse(nowIso) ? newest : nowIso;
    }
    setBox((b) => b && { ...b, ...markedRead(b.items, b.unread, ids) });
    void api.authed('POST', '/me/inbox/read', { app: 'hq', ...(ids && { ids }) });
  };

  const unread = box?.unread;
  useEffect(() => {
    if (unread !== undefined) setBadge(unread); // the app icon's number
  }, [unread]);

  const items = box?.items;
  const sections = useMemo(() => (items ? inboxDays(items, now).map((d) => ({ title: d.day, data: d.items })) : []), [items, now]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const header = (
    <>
      <Header title="Notifications" onBack={back} right={box && box.unread > 0 ? <Pill label="Mark all read" onPress={() => markRead()} /> : undefined} />
      {!box &&
        (failed !== 'no' && !pulled ? (
          <View style={s.state}>
            <Text style={s.stateText}>Couldn’t load your notifications.</Text>
            {failed === 'yes' && <Pill label="Try again" onPress={refresh} />}
          </View>
        ) : (
          <View style={s.state}>
            <ActivityIndicator color={color.secondary} />
          </View>
        ))}
      {box && failed === 'yes' && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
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
      onEndReached={() => more === 'idle' && void loadMore()}
      ListFooterComponent={
        more === 'loading' ? (
          <ActivityIndicator style={s.foot} color={color.secondary} />
        ) : more === 'failed' ? (
          <View style={[s.foot, s.retry]}>
            <Pill label="Couldn’t load more" spoken="Couldn’t load more. Try again" onPress={() => void loadMore()} />
          </View>
        ) : undefined
      }
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={color.secondary} />}
    />
  );
}

const Gap = () => <View style={s.gap} />;

// "Unread. Staff action: x. Orbit · Risky action. 10:42": one stop between parts, never two.
const spoken = (parts: (string | false)[]) =>
  parts
    .filter((p): p is string => !!p)
    .map((p) => p.trim().replace(/[.!?]+$/, ''))
    .join('. ');

function Row({ row, onPress }: { row: InboxRow; onPress: () => void }) {
  const unread = !row.read;
  const from = fromLine(row);
  const at = timeLabel(row.at);
  return (
    <Pressable
      onPress={unread ? onPress : undefined}
      disabled={!unread}
      accessibilityRole={unread ? 'button' : undefined}
      accessibilityHint={unread ? 'Marks as read' : undefined}
      accessibilityLabel={spoken([unread && 'Unread', row.text, from, at])}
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
  foot: { marginTop: layout.block },
  retry: { marginHorizontal: layout.side, flexDirection: 'row', justifyContent: 'center' },
  row: { paddingHorizontal: layout.side, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  face: { width: FACE, height: FACE, borderRadius: FACE / 2 },
  initials: { backgroundColor: color.fill, justifyContent: 'center', alignItems: 'center' },
  initialsText: { fontFamily: MEDIUM, fontSize: 15, color: color.text },
  lines: { flex: 1, minWidth: 0, gap: 4 },
  text: { fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.text },
  unread: { fontFamily: font.medium },
  from: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  side: { paddingTop: 1, alignItems: 'flex-end', gap: space.small },
  time: { ...figures, fontSize: 12, lineHeight: 16, color: color.secondary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.accent },
});
