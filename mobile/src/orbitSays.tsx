// Orbit talking on a page, as it does in the chat (owner, 19 Nov 2026: "Both" from the Home and Search mockup, its
// Orbit speaks take): the orb beside Orbit's bubble on the left, then your answers as outlined bubbles on your side,
// sent with a tap. Home's Thanks for coming, What do you like? and location notices, and Search's Ask Orbit and
// Nothing here yet. The bubbles are shaped as the chat's (src/app/chat.tsx): 20 round with the 6 tail corner on the speaker's
// side, Orbit's Charcoal (the chat's are Ink since 24 Dec 2026), yours lighter, answers outlined. Shared with the host apps (Orbit Station's Today) since 22 Nov
// 2026; askOrbit, which opens the people app's chat, stays in app/src/orbitSays.tsx. Said and Mine, the two bubbles, are
// exported so a chat can be built from them (Orbit HQ's Orbit AI, 7 Dec 2026).
import { functional } from '@orbit/tokens';
import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { DARK_TINT, Glass } from './glass';
import { color, font, groundAt, space, stoneAt } from './theme';

/** Orbit's orb: the gradient disc with the splash's orbits (app/scripts/chat-orb.cjs), for every app's own use. */
export const ORB = require('../assets/orb.png');

// `picked` makes an answer a choice that stays (an interest), with the accent's dot when on.
export type Answer = { label: string; onPress: () => void; picked?: boolean };

// `then` is what was said since: your answer and Orbit's reply (Loved it). `top` is the gap above it.
// `ink` is the people app's Home and Search (owner, 24 Dec 2026): Ink bubbles with the orb at their head, the answers under them as
// glass pills.
export function OrbitSays({
  title,
  text,
  answers = [],
  then,
  top = space.big,
  amber = false,
  ink = false,
}: {
  title?: string; // none for a single line, as the push ask (src/push.tsx)
  text: string;
  answers?: Answer[];
  then?: { mine: string; reply: string };
  top?: number;
  ink?: boolean;
  amber?: boolean; // a try that didn’t go through ("Couldn’t send the request. Try again."): its words in amber
}) {
  return (
    <View style={[styles.says, { marginTop: top }]}>
      <Said ink={ink}>
        {title && <Text style={styles.title}>{title}</Text>}
        <Text style={[styles.text, amber && styles.amber]} accessibilityRole={amber ? 'alert' : undefined} accessibilityLiveRegion={amber ? 'polite' : undefined}>
          {text}
        </Text>
      </Said>
      {then && (
        <>
          <Mine text={then.mine} />
          <Said ink={ink}>
            <Text style={styles.text}>{then.reply}</Text>
          </Said>
        </>
      )}
      {answers.length > 0 && (
        <View style={[styles.answers, ink && styles.inkAnswers]}>
          {answers.map((a) => (
            <Pressable
              key={a.label}
              onPress={a.onPress}
              accessibilityRole="button"
              accessibilityState={a.picked === undefined ? undefined : { selected: a.picked }}
              hitSlop={4} // a 38pt bubble, 46 to the finger
              style={({ pressed }) => [!ink && [styles.bubble, styles.answer], pressed && styles.pressed]}>
              {ink ? (
                <Glass tint={DARK_TINT} style={styles.pill}>
                  {a.picked && <View style={styles.dot} />}
                  <Text style={styles.pillText}>{a.label}</Text>
                </Glass>
              ) : (
                <>
                  {a.picked && <View style={styles.dot} />}
                  <Text style={styles.answerText}>{a.label}</Text>
                </>
              )}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

// One of Orbit's bubbles, the orb at its foot (at its head in Ink).
export function Said({ children, ink = false }: { children: ReactNode; ink?: boolean }) {
  return (
    <View style={[styles.row, ink && styles.inkRow]}>
      <Image source={ORB} style={[styles.orb, ink && styles.inkOrb]} accessible accessibilityRole="image" accessibilityLabel="Orbit" />
      <View style={[styles.bubble, styles.theirs, ink && styles.inkTheirs]}>{children}</View>
    </View>
  );
}

// Your bubble on the right, with `face` (your initials) beside it when given.
export function Mine({ text, face }: { text: string; face?: ReactNode }) {
  const bubble = (
    <View style={[styles.bubble, styles.mine]}>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
  if (!face) return bubble;
  return (
    <View style={[styles.row, styles.mineRow]}>
      {bubble}
      {face}
    </View>
  );
}

const styles = StyleSheet.create({
  // On the 20 margins, `top` below what's above it.
  says: { marginHorizontal: 20, gap: space.small },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.small },
  mineRow: { justifyContent: 'flex-end' },
  orb: { width: 28, height: 28, borderRadius: 14 },
  bubble: { maxWidth: '80%', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, gap: 6 },
  theirs: { borderBottomLeftRadius: 6, backgroundColor: groundAt(0.6), borderColor: stoneAt(0.12) },
  inkRow: { alignItems: 'flex-start', gap: 10 },
  inkOrb: { width: 32, height: 32, borderRadius: 16 },
  inkTheirs: { maxWidth: undefined, flexShrink: 1, paddingVertical: 12, paddingHorizontal: 16, borderBottomLeftRadius: 20, borderTopLeftRadius: 4, borderWidth: 0, backgroundColor: color.fill },
  inkAnswers: { marginLeft: 42, marginTop: 2, justifyContent: 'flex-start' },
  pill: { minHeight: 36, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillText: { fontFamily: font.title, fontSize: 14, color: color.text },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: 6, backgroundColor: stoneAt(0.14), borderColor: stoneAt(0.24) },
  answers: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space.small },
  answer: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomRightRadius: 6, borderColor: stoneAt(0.32) },
  pressed: { opacity: 0.7 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.accent },
  title: { fontFamily: font.title, fontSize: 18, lineHeight: 24, color: color.text },
  text: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  amber: { color: functional.amber },
  answerText: { fontFamily: font.text, fontSize: 15, lineHeight: 20, color: color.text },
});
