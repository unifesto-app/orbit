// A saved list as a folder (owner, 24 Dec 2026): its next events' posters tucked in, its name, when the next one is, and
// how many are coming up.
import { alpha, palette, role } from '@orbit/tokens';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Event } from '../events';
import { Poster } from '../rows';
import { color, figures, font } from '../theme';
import type { List } from './saves';

const POSTER = 60;
const TURN = [-7, 3, 8]; // degrees, left to right
const BACK = '#1f1a33'; // Ink in shade, behind the posters
const LIT = '#40366a'; // Ink lit from the top left, as Explore's Ink card
const text = { numberOfLines: 1, maxFontSizeMultiplier: 1.2 } as const; // its height is fixed

export function Folder({ list, width, upcoming, past }: { list: List; width: number; upcoming: readonly Event[]; past: readonly Event[] }) {
  const step = Math.min(40, (width - POSTER - 28) / 2); // closer together on a narrow phone
  const next = upcoming[0]?.when.split(' · ')[0]; // "Sat 21 Nov"
  return (
    <Pressable
      onPress={() => router.push(`/account/list/${list.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${list.name}, ${upcoming.length} coming up${next ? `, next ${next}` : ''}`}
      style={({ pressed }) => [styles.folder, { width }, pressed && styles.pressed]}>
      <View style={styles.tab} />
      <View style={styles.back} />
      {[...upcoming, ...past].slice(0, 3).map((e, i) => (
        <View key={e.id} style={[styles.poster, { left: 14 + i * step, top: (i % 2) * 6 + 2, transform: [{ rotate: `${TURN[i]}deg` }] }]}>
          <Poster media={e.poster} width={POSTER} label={e.title} />
        </View>
      ))}
      <View style={styles.front}>
        <Text {...text} style={styles.name}>{list.name}</Text>
        <Text {...text} style={styles.line}>{next ? <>Next <Text style={styles.num}>{next}</Text></> : 'Nothing coming up'}</Text>
        <Text {...text} style={styles.count}>
          <Text style={styles.big}>{upcoming.length}</Text>  coming up
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  folder: { height: 194 },
  pressed: { opacity: 0.7 },
  tab: { position: 'absolute', left: 0, top: 0, width: 84, height: 40, borderTopLeftRadius: 14, borderTopRightRadius: 14, backgroundColor: BACK },
  back: { position: 'absolute', left: 0, right: 0, top: 18, bottom: 0, borderCurve: 'continuous', borderRadius: 22, borderTopLeftRadius: 0, backgroundColor: BACK },
  poster: { position: 'absolute', borderRadius: 6, boxShadow: `-4px 6px 14px ${alpha(role.shadow, 0.45)}` },
  front: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 118,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderCurve: 'continuous',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    backgroundImage: `linear-gradient(160deg, ${LIT} 0%, ${palette.ink} 60%)`,
    boxShadow: `0 -6px 16px ${alpha(role.shadow, 0.35)}`,
  },
  name: { fontFamily: font.title, fontSize: 16, lineHeight: 20, color: color.text },
  line: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  num: { ...figures },
  count: { marginTop: 'auto', fontFamily: font.text, fontSize: 13, lineHeight: 36, color: color.secondary },
  big: { ...figures, fontSize: 32, color: color.text },
});
