// The categories: Search's Explore, a sideways row of cards (ExploreRow), and Account › Interests, where you pick the
// kinds of event you like (owner, 19 Nov 2026: "add interest cards for events"), still Explore's old boxes, one drawing
// and one colour each (CategoryGrid).
import { type CategorySlug, categories } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { Image, type ImageSourcePropType, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { SeatCard } from './rows';
import { color, font, space } from './theme';

// Each category's own colour (owner, 15 Nov 2026: "bring various accents to each explore", "also based on category
// give the accent"), for its 3D prop (src/props.tsx) and its card's glow: a terminal's cyan for hackathons, the
// spotlight's yellow for comedy, the pitch's green for sports, a screen's blue for events, and so on. Open Color's 8
// shades plus the brand blue.
export const CATEGORY_COLOR: Record<CategorySlug, string> = {
  hackathons: '#1098AD', // terminal cyan: a bulb with code in it
  comedy: '#FCC419', // spotlight yellow: a laughing face
  jams: '#D6336C', // pink: two notes (Music's, until 19 Nov 2026's eight tiles)
  meetups: '#E8590C', // warm orange: three people
  fests: '#E03131', // red: a string of lights
  sports: '#2F9E44', // pitch green: a football and a cricket bat
  // A screen's blue: Film's reel and camera, standing in for Events (gigs, screenings, talks, workshops) until it has
  // its own drawing. The drawing is baked blue; the brand accent is Sage since 18 Nov 2026.
  events: '#295EFF',
  gaming: '#AE3EC9', // neon grape: a controller
  workshops: '#7048E8', // violet: a chalkboard (owner, 26 Nov 2026: workshops and run clubs as their own kinds)
  'run-clubs': '#0CA678', // teal: a running track
};
// The approved drawings, done one by one (owner, 15 Nov 2026: "lets do one by one", "get approval and changes after
// going to next", "film approved"): Canva AI line art in the style of the owner's bulb, shaded ("add shade on it"),
// downloaded by the owner as SVG ("use svg's only"). Only the background around it is cleared; the drawing stays
// filled ("i dont want transparent b/w the image i need filled one same"), recoloured in its category's colour (deep
// lines, a light tint running from near white top left to stronger bottom right, as the props) and baked into the PNG
// ("add the same tint to the svg"). Every category has one, so the 3D props they replaced are gone.
const CATEGORY_ART: Record<CategorySlug, ImageSourcePropType> = {
  hackathons: require('../assets/explore/hackathons.png'),
  comedy: require('../assets/explore/comedy.png'),
  jams: require('../assets/explore/jams.png'),
  meetups: require('../assets/explore/meetups.png'),
  fests: require('../assets/explore/fests.png'),
  sports: require('../assets/explore/sports.png'),
  events: require('../assets/explore/events.png'),
  gaming: require('../assets/explore/gaming.png'),
  // TEMPORARY stand-ins: these wait for the owner's own drawings (each made in Canva and approved one by one), then
  // swap in workshops.png and run-clubs.png.
  workshops: require('../assets/explore/events.png'),
  'run-clubs': require('../assets/explore/sports.png'),
};
// A lone shape fills its whole square where a scene doesn't, so it's drawn smaller ("music is large, make little
// small"), and Fests, wide and short, a little bigger ("increase its size little"); scaled about the centre, so the
// card and its seat keep their size.
const ART_SCALE: Partial<Record<CategorySlug, number>> = { jams: 0.85, fests: 1.15 };
// The boxes' rows: three, three and four for the ten tiles (26 Nov 2026, as the owner's "Explore Three Three Four" for
// ten, 15 Nov; it was four and four for the eight tiles from 19 Nov), in the Discover doc's order. Fewer (staff hid
// some from Interests, orbit-pm X13) go in threes, a lone last one joining the row before.
type Category = (typeof categories)[number];
function rowsOf(list: readonly Category[]) {
  const rows: Category[][] = [];
  for (let i = 0; i < list.length; i += 3) rows.push(list.slice(i, i + 3));
  if (rows.length > 1 && rows.at(-1)!.length === 1) rows.at(-2)!.push(rows.pop()![0]!);
  return rows;
}

// A category as a box like Home's host cards (owner, 15 Nov 2026: "add the Types in boxes same as hosts in home"): its
// drawing on the top rim where a host's logo sits, and its name, nothing else (owner: "from 1 event from card").
// Sized to its box, since a row of four is narrow: the drawing is about 62% of the width. `picked` (Interests) puts
// an accent dot before the name, as a chip's pick: an element, never accent text.
function CategoryCard({
  slug,
  label,
  width,
  picked,
  onPress,
}: {
  slug: CategorySlug;
  label: string;
  width: number;
  picked?: boolean;
  onPress: () => void;
}) {
  const size = Math.round(width * 0.62);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={picked === undefined ? undefined : { selected: picked }}>
      <SeatCard
        width={width}
        size={size}
        tint={CATEGORY_COLOR[slug]}
        dome={false}
        seat={<Image source={CATEGORY_ART[slug]} fadeDuration={0} style={{ width: size, height: size, transform: [{ scale: ART_SCALE[slug] ?? 1 }] }} />}>
        <View style={styles.text}>
          {picked && <View style={styles.dot} />}
          <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {label}
          </Text>
        </View>
      </SeatCard>
    </Pressable>
  );
}

// Every category (or `only` these, in that order) in rows, on the page's 20pt margins. `picked`, when given,
// marks the ones chosen; a tap calls `onPress` with the category. `width` is the room it has, margins left out.
export function CategoryGrid({ width, onPress, picked, only }: { width: number; onPress: (slug: CategorySlug) => void; picked?: readonly CategorySlug[]; only?: readonly CategorySlug[] }) {
  const list = only ? only.flatMap((slug) => categories.filter((c) => c.slug === slug)) : categories;
  return (
    <View style={styles.grid}>
      {rowsOf(list).map((row) => (
        <View key={row[0]!.slug} style={styles.row}>
          {row.map((c) => (
            <CategoryCard
              key={c.slug}
              slug={c.slug}
              label={c.label}
              width={(width - (row.length - 1) * space.small) / row.length}
              picked={picked && picked.includes(c.slug)}
              onPress={() => onPress(c.slug)}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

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
  // 8 between boxes so three and four fit across; 16 between rows, room for each drawing poking over the edge.
  grid: { marginHorizontal: 20, gap: 16 },
  row: { flexDirection: 'row', gap: space.small },
  // Centred in the face below the drawing, since a category card has no button at the bottom.
  text: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingBottom: space.small },
  dot: { width: 6, height: 6, borderCurve: 'continuous', borderRadius: 3, backgroundColor: color.accent },
  // Home's host card name, shrinking a little in the narrow row of four.
  name: { flexShrink: 1, fontFamily: font.title, fontSize: 14, color: color.text, textAlign: 'center' },
});
