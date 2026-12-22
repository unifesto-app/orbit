import { navFor } from '@orbit/contract';
import { DARK_TINT, Glass } from '@orbit/mobile/glass';
import { Figures, Header, MEDIUM, Section, layout, styles as ui } from '@orbit/mobile/parts';
import { useTabBarScroll } from '@orbit/mobile/tabBar';
import { TAB_ICONS } from '@orbit/mobile/tabs';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { palette } from '@orbit/tokens';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import {
  countsOf,
  groupsOf,
  JUMP,
  KIND_TITLE,
  type Group,
  type Kind,
  type NoRead,
  kindsFor,
  readRecents,
  readsFor,
  recentKind,
  type Recent,
  type Row,
  splitHit,
  withRecent,
} from '../../../../search';
import { api, kept, SEARCHES, useSession } from '../../../../session';

const WEB = 'https://hq.heyorbit.in'; // Orbit HQ on the web, where each row's page is, as on Home
const open = (path: string) => Linking.openURL(`${WEB}${path}`).catch(() => {});

type Found = { q: string; groups: Group[] } | { q: string; failed: true } | { q: string; why: NoRead };

// Search (Take 1, hq-canvas/Search.dc.html and SearchResults.dc.html): one line, run on Return only, never per keystroke,
// since every people, bookings and support search writes an audit row. It reads only what this person's pages open
// (search.ts), and each row opens its page on the web.
export default function Search() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const onTabScroll = useTabBarScroll(); // shrinks the tab bar on the way down
  const [text, setText] = useState('');
  const [at, setAt] = useState<Kind | 'all'>('all');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [recents, setRecents] = useState<Recent[]>(() => readRecents(kept.get(SEARCHES)));
  const seq = useRef(0); // the newest search; an older one's answer landing late (or after leaving) is dropped
  const flying = useRef(false); // a search waiting on its answer: another Return waits for it
  useEffect(() => () => void seq.current++, []);
  if (!me?.staff) return null; // the staff gate never lets this happen
  const staff = me.staff;
  const kinds = kindsFor(staff);

  const run = async (line: string) => {
    const q = line.trim();
    if (!q || flying.current) return;
    setText(q);
    const mine = ++seq.current;
    const { reads, why } = readsFor(staff, q);
    if (why) {
      setBusy(false);
      return setFound({ q, why });
    }
    flying.current = true;
    setBusy(true);
    const answers = await Promise.all(reads.map(async (read) => ({ read, data: await api.authed<unknown>('GET', read.path).then((r) => (r.ok ? r.data : null)) })));
    if (mine !== seq.current) return; // cleared, or left, meanwhile
    flying.current = false;
    setBusy(false);
    const groups = groupsOf(answers);
    if (groups.every((g) => g.failed)) return setFound({ q, failed: true });
    setFound({ q, groups });
    setRecents((list) => {
      const next = withRecent(list, { q, kind: recentKind(q, groups) });
      if (next !== list) kept.set(SEARCHES, JSON.stringify(next));
      return next;
    });
  };
  const clear = () => {
    seq.current++;
    flying.current = false;
    setBusy(false);
    setText('');
    setFound(null);
    setAt('all');
  };

  const groups = found && 'groups' in found ? found.groups : null;
  const counts = groups && countsOf(groups);
  const shown = groups?.filter((g) => at === 'all' || g.kind === at);
  const pages = navFor(staff)
    .flatMap((s) => s.items)
    .filter((i) => JUMP.includes(i.href))
    .sort((a, b) => JUMP.indexOf(a.href) - JUMP.indexOf(b.href));

  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      keyboardShouldPersistTaps="handled" // a tap on a chip or a row works with the keyboard up
      keyboardDismissMode="on-drag"
      scrollEventThrottle={16}
      onScroll={onTabScroll}
    >
      <Header title="Search" />
      <Glass tint={DARK_TINT} style={[s.field, !!text && s.fieldOn]}>
        <Image source={TAB_ICONS.search.icon} style={s.lens} />
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={(e) => run(e.nativeEvent.text)}
          placeholder="Name, phone, email or ID"
          placeholderTextColor={stoneAt(0.4)}
          selectionColor={color.accent}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Search"
          style={s.input}
        />
        {!!text && (
          <Pressable onPress={clear} accessibilityRole="button" accessibilityLabel="Clear" hitSlop={8} style={({ pressed }) => [s.clear, pressed && ui.pressed]}>
            <Svg width={12} height={12} viewBox="0 0 12 12">
              <Path d="M3 3l6 6M9 3l-6 6" stroke={color.text} strokeWidth={1.6} strokeLinecap="round" />
            </Svg>
          </Pressable>
        )}
      </Glass>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.chips} accessibilityLabel="Look in">
        {(['all', ...kinds] as const).map((k) => {
          const on = k === at;
          const label = k === 'all' ? 'All' : KIND_TITLE[k];
          return (
            <Pressable key={k} onPress={() => setAt(k)} accessibilityRole="button" accessibilityState={{ selected: on }} style={({ pressed }) => [s.chip, on && s.chipOn, pressed && ui.pressed]}>
              <Text style={[s.chipText, on && s.chipTextOn]}>
                {counts?.[k] !== undefined ? (
                  <>
                    {`${label} `}
                    <Text style={figures}>{counts[k]}</Text>
                  </>
                ) : (
                  label
                )}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {busy ? (
        <View style={s.state}>
          <ActivityIndicator color={color.secondary} />
        </View>
      ) : found && 'why' in found ? (
        <Text style={s.plain}>
          {found.why === 'short' ? 'Type a little more: at least 3 letters of a name, or a whole phone number, email or payment id.' : 'Your access can’t search this. Try a name or another kind of search.'}
        </Text>
      ) : found && 'failed' in found ? (
        <Text style={s.plain}>Couldn’t search just now. Try again.</Text>
      ) : shown ? (
        !shown.some((g) => g.failed || g.rows.length) ? (
          <Text style={s.plain}>Nothing found for “{found!.q}”.</Text>
        ) : (
          shown
            .filter((g) => g.failed || g.rows.length)
            .map((g) =>
              g.failed ? (
                <Text key={g.kind} style={s.plain}>
                  Couldn’t load {KIND_TITLE[g.kind]}.
                </Text>
              ) : (
                <View key={g.kind}>
                  <Section title={`${KIND_TITLE[g.kind]} · ${g.rows.length}`} />
                  <View style={s.rows}>
                    {g.rows.map((r) => (
                      <ResultRow key={r.id} row={r} q={found!.q} />
                    ))}
                  </View>
                </View>
              ),
            )
        )
      ) : (
        <>
          {recents.length > 0 && (
            <>
              <Section title="Recent" />
              <View style={s.recents}>
                {recents.map((r, i) => (
                  <Pressable
                    key={r.q}
                    onPress={() => run(r.q)}
                    accessibilityRole="button"
                    accessibilityLabel={`${r.q}, ${r.kind}`}
                    style={({ pressed }) => [s.recent, i > 0 && s.recentLine, pressed && ui.pressed]}
                  >
                    <Text style={s.recentText} numberOfLines={1}>
                      {r.q}
                    </Text>
                    <Text style={s.sub}>{r.kind}</Text>
                    <Svg width={14} height={14} viewBox="0 0 16 16">
                      <Path d="M5 11 11 5M6 5h5v5" fill="none" stroke={color.secondary} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
                    </Svg>
                  </Pressable>
                ))}
              </View>
            </>
          )}
          {pages.length > 0 && (
            <>
              <Section title="Jump to" />
              <View style={s.pages}>
                {pages.map((p) => (
                  <Pressable key={p.href} onPress={() => open(p.href)} accessibilityRole="link" style={({ pressed }) => pressed && ui.pressed}>
                    <Glass style={s.page}>
                      <Text style={s.pageText}>{p.label}</Text>
                    </Glass>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

/** A found item: its face, the title with the typed part bold, a sub line and a value; it opens its page on the web. */
function ResultRow({ row, q }: { row: Row; q: string }) {
  const [before, hit, after] = splitHit(row.title, q);
  const person = row.kind === 'people' || row.kind === 'support'; // a support thread is a person's: their face
  return (
    <Pressable
      onPress={() => open(row.href)}
      accessibilityRole="link"
      accessibilityLabel={[row.title, row.sub, row.value].filter(Boolean).join(', ')}
      style={({ pressed }) => [s.row, pressed && ui.pressed]}
    >
      <View style={[s.face, person ? s.faceRound : s.faceSquare]}>
        <Text style={s.faceText}>{row.face}</Text>
      </View>
      <View style={s.rowText}>
        <Text style={s.title} numberOfLines={1}>
          {before}
          {!!hit && <Text style={s.hit}>{hit}</Text>}
          {after}
        </Text>
        {!!row.sub && (
          <Text style={s.sub} numberOfLines={1}>
            <Figures>{row.sub}</Figures>
          </Text>
        )}
      </View>
      {!!row.value && (
        <Text style={s.sub}>
          <Figures>{row.value}</Figures>
        </Text>
      )}
    </Pressable>
  );
}

const FACE = 44;
const s = StyleSheet.create({
  field: { marginTop: layout.block, marginHorizontal: layout.side, height: 48, paddingLeft: 16, paddingRight: 10, borderRadius: 24, borderWidth: 1, borderColor: stoneAt(0.24), flexDirection: 'row', alignItems: 'center', gap: 10, overflow: 'hidden' },
  fieldOn: { borderColor: stoneAt(0.56) },
  lens: { width: 18, height: 18, tintColor: color.text, opacity: 0.64 },
  input: { flex: 1, height: '100%', fontFamily: font.text, fontSize: 16, color: color.text },
  clear: { width: 28, height: 28, borderRadius: 14, backgroundColor: stoneAt(0.14), justifyContent: 'center', alignItems: 'center' },
  chips: { marginTop: layout.heading, paddingHorizontal: layout.side, gap: space.small },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: stoneAt(0.12), justifyContent: 'center' },
  chipOn: { backgroundColor: stoneAt(0.14), borderColor: stoneAt(0.24) },
  chipText: { fontFamily: font.medium, fontSize: 14, color: color.secondary },
  chipTextOn: { fontFamily: font.label, color: color.text },
  state: { marginTop: layout.section, minHeight: 120, justifyContent: 'center', alignItems: 'center' },
  plain: { marginTop: layout.section, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  rows: { marginHorizontal: layout.side, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  face: { width: FACE, height: FACE, justifyContent: 'center', alignItems: 'center' },
  faceRound: { borderRadius: FACE / 2, backgroundColor: color.fill }, // a person: round, in the fill (Ink)
  faceSquare: { borderRadius: 6, borderCurve: 'continuous', backgroundColor: palette.indigo }, // anything else: the house corner, in Indigo
  faceText: { fontFamily: font.title, fontSize: 15, color: color.text },
  rowText: { flex: 1, gap: 4 },
  title: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  hit: { fontFamily: font.label },
  sub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  recents: { marginHorizontal: layout.side },
  recent: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  recentLine: { borderTopWidth: 1, borderTopColor: stoneAt(0.12) },
  recentText: { flex: 1, fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  pages: { marginHorizontal: layout.side, flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  page: { height: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', overflow: 'hidden' },
  pageText: { fontFamily: MEDIUM, fontSize: 15, color: color.text },
});
