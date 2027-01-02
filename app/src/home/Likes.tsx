// What do you like? (APP54 S20), asked once, signed in, on Home itself: tap the kinds of event, then Done. What's tapped is
// held here till then, as the first one saved ends the asking. Not now ends it too; Interests stays on Account.
import { categories, type CategorySlug } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useOffered } from '../content';
import { Button } from '../look/Button';
import { PassSheet } from '../look/Pass';
import { gap, TAP, tone } from '../look/sizes';
import { T } from '../look/T';
import { setInterests, skipInterests } from '../session';

export function Likes({ width }: { width: number }) {
  const offered = useOffered();
  const [picked, setPicked] = useState<readonly CategorySlug[]>([]);
  const turn = (slug: CategorySlug) => setPicked((all) => (all.includes(slug) ? all.filter((s) => s !== slug) : [...all, slug]));
  const c = tone.lilac;
  return (
    <PassSheet on="lilac" width={width}>
      <View style={styles.page}>
        <T size="title" ink={c.text} accessibilityRole="header">
          What do you like?
        </T>
        <T ink={c.soft} style={styles.why}>
          Home puts them first.
        </T>
        <View style={styles.kinds}>
          {offered
            .flatMap((slug) => categories.filter((k) => k.slug === slug))
            .map((k) => {
              const on = picked.includes(k.slug);
              return (
                <Pressable key={k.slug} onPress={() => turn(k.slug)} accessibilityRole="checkbox" accessibilityLabel={k.label} accessibilityState={{ checked: on }} style={({ pressed }) => [styles.kind, on && styles.on, pressed && styles.pressed]}>
                  <T strong line={1.25} ink={on ? palette.pearl : palette.ink}>
                    {k.label}
                  </T>
                </Pressable>
              );
            })}
        </View>
        <View style={styles.act}>{picked.length > 0 ? <Button label="Done" main on="lilac" onPress={() => setInterests(picked)} /> : <Button label="Not now" on="lilac" onPress={skipInterests} />}</View>
      </View>
    </PassSheet>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: gap.block, paddingHorizontal: gap.wide, paddingBottom: gap.wide },
  why: { marginTop: gap.small },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: gap.small, marginTop: gap.block, marginBottom: gap.wide },
  kind: { minHeight: TAP, justifyContent: 'center', paddingVertical: gap.small, paddingHorizontal: 21, borderRadius: 999, backgroundColor: alpha(palette.pearl, 0.62) },
  on: { backgroundColor: palette.ink },
  act: { alignItems: 'flex-start' },
  pressed: { opacity: 0.7 },
});
