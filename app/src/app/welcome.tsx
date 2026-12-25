// The first open (board A8 First open, 24 Dec 2026, pattern 38 "things in orbit"): Search on a phone, with the four lit
// symbols and two posters on tilted rings round it. Shown once (src/welcome.ts), before anything asks for the location.
// Get started goes to Home, already under it; Sign in opens the sign-in sheet, which closes back here, or on to Home
// once signed in. It counts as seen when it's left, however that is.
// The art is baked by scripts/first-open.cjs; the rings are plain borders, as Android draws SVGs on the main thread. Still, as on the board.
import { alpha, palette } from '@orbit/tokens';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '../glass';
import { needsAccount, useSignedIn } from '../session';
import { color, font, radius } from '../theme';
import { markWelcomed } from '../welcomed';

// The board's art, in its own points: the rings' box, 390 wide, with their centre in the middle.
const ART = { width: 390, height: 452 };
const MOST = 1.6; // on a tablet; the art is baked for this much
const PHONE = { width: 168, height: 358 };

type Item = { art: ImageSourcePropType; x: number; y: number; w: number; h: number; poster?: true }; // x, y: across and down the ring, 0 to 1
const BACK: Item[] = [
  { art: require('../../assets/welcome/spark.png'), x: 0.5, y: 0, w: 34, h: 34 },
  { art: require('../../assets/welcome/mic.png'), x: 0.14, y: 0.82, w: 48, h: 64, poster: true },
  { art: require('../../assets/welcome/pearl.png'), x: 0.93, y: 0.74, w: 26, h: 26 },
];
const FRONT: Item[] = [
  { art: require('../../assets/welcome/star.png'), x: 0.07, y: 0.3, w: 34, h: 34 },
  { art: require('../../assets/welcome/jam.png'), x: 0.86, y: 0.88, w: 54, h: 72, poster: true },
  { art: require('../../assets/welcome/heart.png'), x: 0.93, y: 0.26, w: 32, h: 32 },
];

export default function Welcome() {
  const insets = useSafeAreaInsets();
  useEffect(() => markWelcomed, []); // as it goes, by either button or Android's back

  const focused = useIsFocused();
  const signedIn = useSignedIn();
  // Signed in, once the sheet and any question it asked after have closed.
  useEffect(() => {
    if (!signedIn || !focused) return;
    const t = setTimeout(toHome, 400); // once iOS has slid the sheet away, as freshDone waits (src/ways.ts)
    return () => clearTimeout(t);
  }, [signedIn, focused]);

  // The room the words and buttons leave, whatever the window or the text size: the art fits itself in it.
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const scale = Math.min(room.width / ART.width, room.height / ART.height, MOST);

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }]}>
      <View style={styles.room} onLayout={(e) => setRoom(e.nativeEvent.layout)}>
        {scale > 0 && (
          <View style={[styles.art, { transform: [{ scale }] }]}>
            <View style={styles.glow} />
            <Ring width={330} height={440} tilt={24} items={BACK} />
            <View style={styles.phone} accessible accessibilityRole="image" accessibilityLabel="Orbit’s Search on a phone">
              <Image source={require('../../assets/welcome/search.png')} style={styles.shot} fadeDuration={0} />
            </View>
            <Ring width={356} height={150} tilt={-18} items={FRONT} />
          </View>
        )}
      </View>
      <View style={styles.foot}>
        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
          Everything on,{'\n'}near you
        </Text>
        <Pressable onPress={toHome} accessibilityRole="button">
          <Glass style={styles.start}>
            <Text style={styles.startText} maxFontSizeMultiplier={1.6}>Get started</Text>
          </Glass>
        </Pressable>
        <Pressable onPress={() => needsAccount()} accessibilityRole="button" style={styles.signIn}>
          <Text style={styles.signInText} maxFontSizeMultiplier={1.6}>Sign in</Text>
        </Pressable>
      </View>
    </View>
  );
}

function toHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

// One tilted ring and the things on it, each turned back upright.
function Ring({ width, height, tilt, items }: { width: number; height: number; tilt: number; items: Item[] }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.ring, { width, height, left: (ART.width - width) / 2, top: (ART.height - height) / 2, transform: [{ rotate: `${tilt}deg` }] }]}>
      {items.map(({ art, x, y, w, h, poster }) => (
        // From inside the 1px border, as the board's are.
        <Image
          key={`${x}`}
          source={art}
          fadeDuration={0}
          style={[{ position: 'absolute', width: w, height: h, left: x * (width - 2) - w / 2, top: y * (height - 2) - h / 2, transform: [{ rotate: `${-tilt}deg` }] }, poster && styles.poster]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground, overflow: 'hidden' },
  room: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  art: { position: 'absolute', ...ART },
  glow: {
    position: 'absolute',
    left: (ART.width - 510) / 2,
    top: (ART.height - 510) / 2,
    width: 510,
    height: 510,
    backgroundImage: `radial-gradient(circle closest-side, ${alpha(palette.iris, 0.34)}, ${alpha(palette.indigo, 0.16)} 42%, ${alpha(palette.charcoal, 0)} 96%)`,
  },
  ring: { position: 'absolute', borderWidth: 1, borderColor: alpha(palette.lilac, 0.3), borderRadius: '50%' },
  poster: { borderRadius: radius.md },
  phone: {
    position: 'absolute',
    left: (ART.width - PHONE.width) / 2,
    top: (ART.height - PHONE.height) / 2,
    ...PHONE,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: '#3a3648', // the board's phone edge, a shade no token has
    backgroundColor: color.ground,
    overflow: 'hidden',
    boxShadow: `0 28px 60px ${alpha(palette.shade, 0.7)}`,
  },
  shot: { width: PHONE.width - 4, height: PHONE.height - 3 }, // 390 x 844, inside the edge, its last point cut
  foot: { width: '100%', maxWidth: 390, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 16, gap: 8 },
  title: { fontFamily: font.headline, fontSize: 32, lineHeight: 38, letterSpacing: -0.32, color: color.text, textAlign: 'center', marginBottom: 16 },
  start: { minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  startText: { fontFamily: font.title, fontSize: 15, color: color.text },
  signIn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  signInText: { fontFamily: font.title, fontSize: 14, color: color.text },
});
