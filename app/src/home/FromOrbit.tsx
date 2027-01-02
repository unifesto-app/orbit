// From Orbit, on Home (APP54 S20): staff's own picture with its words and a button, from Galaxy's App content, and under it
// the way to Ask Orbit. Only their image slide shows here; their featured picks and wide ads don't (the owner, 2 Jan 2027).
import type { Slide } from '@orbit/contract';
import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '../look/Button';
import { Photo } from '../look/Photo';
import { gap } from '../look/sizes';
import { T } from '../look/T';
import { useLargeText } from '../useLayout';

export function FromOrbit({ slide: s }: { slide: Slide }) {
  const large = useLargeText();
  return (
    <View style={[styles.band, large && styles.column]}>
      <View style={!large && styles.grow}>
        <T size="big" line={1.08} accessibilityRole="header">
          {s.label}
        </T>
        {s.href !== undefined && (
          <View style={styles.act}>
            <Button label={s.action ?? 'Open'} says={`${s.action ?? 'Open'}, ${s.label}`} onPress={() => router.push(s.href as Href)} />
          </View>
        )}
      </View>
      <Photo picture={{ source: s.image ? { uri: s.image } : null, shape: 'wide', initials: 'o' }} shape="wide" style={styles.photo} />
    </View>
  );
}

export function Mood() {
  return (
    <View style={[styles.band, styles.apart]}>
      <View style={styles.grow}>
        <T size="big" line={1.1} accessibilityRole="header">
          Tell Orbit your mood
        </T>
        <T quiet style={styles.line}>
          It finds the plan.
        </T>
      </View>
      <Button label="Ask" says="Ask Orbit" onPress={() => router.push('/chat')} />
    </View>
  );
}

const styles = StyleSheet.create({
  band: { flexDirection: 'row', alignItems: 'center', gap: gap.part },
  apart: { justifyContent: 'space-between' },
  column: { flexDirection: 'column', alignItems: 'flex-start' },
  grow: { flex: 1 },
  act: { marginTop: gap.block, alignItems: 'flex-start' },
  photo: { width: 170 },
  line: { marginTop: gap.hair },
});
