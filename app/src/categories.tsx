// The categories: Search's Explore, a sideways row of cards (ExploreRow). Account › Interests has its own tiles
// (src/app/account/interests.tsx).
import { type CategorySlug, categories } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { Image, type ImageSourcePropType, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { font, space } from './theme';

// Explore's cards (owner, 23 Dec 2026): each a rich fill lit from its top left, the kind over a short dimmer line, and
// two of its posters tilted off the bottom right corner. No icon, arrow or tag: the whole card is the button.
// A fill: its light, its base, its deep corner, and its text.
const FILLS = {
  iris: ['#b8acee', palette.iris, '#6658a3', palette.charcoal, alpha(palette.charcoal, 0.75)], // dark: Pearl was too faint on it (owner, 24 Dec 2026)
  ink: ['#40366a', palette.ink, '#19152a', palette.pearl, alpha(palette.pearl, 0.6)],
  pearl: ['#fffbf3', palette.pearl, '#ddd2bd', palette.charcoal, alpha(palette.charcoal, 0.52)],
  indigo: ['#6f64a0', palette.indigo, '#332b51', palette.pearl, alpha(palette.pearl, 0.62)],
  lilac: ['#e6e1fa', palette.lilac, '#9b91d2', palette.charcoal, alpha(palette.charcoal, 0.55)],
} as const;
// The posters are baked by scripts/explore-posters.cjs, each pair the bottom 160 x 156 of a 160 x 216 card.
const EXPLORE: Record<CategorySlug, { line: string; fill: keyof typeof FILLS; art: ImageSourcePropType }> = {
  comedy: { line: 'Stand-up', fill: 'iris', art: require('../assets/explore/posters/comedy.png') },
  jams: { line: 'Live music', fill: 'ink', art: require('../assets/explore/posters/jams.png') },
  meetups: { line: 'New people', fill: 'pearl', art: require('../assets/explore/posters/meetups.png') },
  hackathons: { line: 'Build nights', fill: 'indigo', art: require('../assets/explore/posters/hackathons.png') },
  fests: { line: 'Big nights', fill: 'lilac', art: require('../assets/explore/posters/fests.png') },
  workshops: { line: 'Hands-on', fill: 'ink', art: require('../assets/explore/posters/workshops.png') },
  gaming: { line: 'Game nights', fill: 'iris', art: require('../assets/explore/posters/gaming.png') },
  sports: { line: 'Pick-up games', fill: 'pearl', art: require('../assets/explore/posters/sports.png') },
  'run-clubs': { line: 'Early miles', fill: 'indigo', art: require('../assets/explore/posters/run-clubs.png') },
  events: { line: 'Gigs and films', fill: 'lilac', art: require('../assets/explore/posters/events.png') },
};

function ExploreCard({ slug, label, width, height, onPress }: { slug: CategorySlug; label: string; width: number; height: number; onPress: () => void }) {
  const { line, fill, art } = EXPLORE[slug];
  const [light, base, deep, ink, dim] = FILLS[fill];
  const backgroundImage = `radial-gradient(ellipse 120% 75% at 10% 0%, ${light} 0%, ${alpha(light, 0)} 62%), linear-gradient(160deg, ${base} 30%, ${deep} 100%)`;
  const text = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.8, maxFontSizeMultiplier: 1.2 } as const;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}, ${line}`} style={[styles.card, { width, height, backgroundImage }]}>
      <Image source={art} fadeDuration={0} style={[styles.posters, { width, height: (width * 156) / 160 }]} />
      <Text {...text} style={[styles.kind, { color: ink }]}>
        {label}
      </Text>
      <Text {...text} style={[styles.kind, { color: dim }]}>
        {line}
      </Text>
    </Pressable>
  );
}

// Every category as a row that scrolls sideways off the screen's edges; larger cards on a tablet. `left` and `right` are
// the page's margins, which the row runs out over: the first card starts on the left one.
export function ExploreRow({ left, right, onPress }: { left: number; right: number; onPress: (slug: CategorySlug) => void }) {
  const { width } = useWindowDimensions();
  const size = width >= 1000 ? { width: 188, height: 248 } : width >= 600 ? { width: 192, height: 256 } : { width: 160, height: 216 };
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" // as the page's: one tap works with the keyboard up
      style={{ marginLeft: -left, marginRight: -right }}
      contentContainerStyle={{ paddingLeft: left, paddingRight: right, gap: width >= 600 ? 12 : space.small }}>
      {categories.map((c) => (
        <ExploreCard key={c.slug} slug={c.slug} label={c.label} {...size} onPress={() => onPress(c.slug)} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // A text card's corner and padding (owner: 22, with 16 inside).
  card: { borderCurve: 'continuous', borderRadius: 22, overflow: 'hidden', paddingTop: 16, paddingLeft: 16, paddingRight: 12 },
  posters: { position: 'absolute', left: 0, bottom: 0 },
  kind: { fontFamily: font.title, fontSize: 20, lineHeight: 24, letterSpacing: -0.2 },
});
