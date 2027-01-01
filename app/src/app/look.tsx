// The look page (APP53 S01): every shared part of the redrawn app on one page, for trying them on a real phone. Only a
// development build opens it: `heyorbit://look`. It's a workbench, never a copy of a screen.
import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventPhoto, FadedPhoto, Photo, type Picture } from '../look/Photo';
import { edge, gap, type Hour, text, type Tone, tone } from '../look/sizes';
import { color, figures, font } from '../theme';
import { useLayout } from '../useLayout';

// Inside __DEV__, so a store build drops the pictures with the page.
const PICTURES: Record<'white' | 'yellow' | 'bright' | 'dark', Picture> | null = __DEV__
  ? {
      white: { source: require('../../assets/look/white.webp'), shape: 'tall', initials: 'wp' },
      yellow: { source: require('../../assets/look/yellow.webp'), shape: 'tall', initials: 'yp' },
      bright: { source: require('../../assets/look/bright.webp'), shape: 'wide', initials: 'br' },
      dark: { source: require('../../assets/look/dark.webp'), shape: 'wide', initials: 'dk' },
    }
  : null;
const NONE: Picture = { source: null, initials: 'gb' };
const HOURS: Hour[] = ['pearl', 'lilac', 'iris', 'indigo', 'ink'];

export default function Look() {
  return PICTURES ? <Page pictures={PICTURES} /> : <Redirect href="/" />;
}

function Page({ pictures: p }: { pictures: NonNullable<typeof PICTURES> }) {
  const insets = useSafeAreaInsets();
  const { width } = useLayout();
  const inner = width - 2 * edge.phone;
  const all = [p.white, p.yellow, p.bright, p.dark, NONE];
  return (
    <ScrollView style={styles.page} contentContainerStyle={{ paddingBottom: insets.bottom + gap.section }}>
      <EventPhoto picture={p.bright} width={width} top={insets.top + 22} label="A bright photo, whole, its edges running on" />
      <View style={styles.in}>
        <Text style={styles.title}>The look page</Text>
      </View>

      <Part name="The Event photo: a white poster, a yellow one, a dark photo, none">
        {[p.white, p.yellow, p.dark, NONE].map((x, i) => (
          <EventPhoto key={i} picture={x} width={width} top={40} label="A trial picture" />
        ))}
      </Part>
      <Part name="Narrower than the page, and over">
        <EventPhoto picture={p.dark} width={Math.round(inner * 0.6)} page={width} top={40} label="A trial picture" />
        <EventPhoto picture={p.yellow} width={Math.round(inner * 0.5)} page={width} left={0} top={40} label="A trial picture" />
        <EventPhoto picture={p.bright} width={width} top={40} over label="A trial picture, without colour" />
      </Part>
      <Part name="Into a pass or a ticket" inset>
        {HOURS.map((h, i) => (
          <Faded key={h} picture={all[i]} on={h} width={inner} />
        ))}
      </Part>
      <Part name="Without colour: is every one of these truly grey?" inset>
        {all.map((x, i) => (
          <Faded key={i} picture={x} on="over" width={inner} />
        ))}
      </Part>
      <Part name="Photos in their own shapes" inset>
        <View style={styles.row}>
          {all.map((x, i) => (
            <Photo key={i} picture={x} style={styles.cell} />
          ))}
          {all.map((x, i) => (
            <Photo key={`over ${i}`} picture={x} over shape="square" style={styles.cell} />
          ))}
        </View>
      </Part>
      <Part name="Text sizes" inset>
        {Object.entries(text).map(([name, { size }]) => (
          <Text key={name} style={[figures, { fontSize: size, lineHeight: size * 1.1, color: color.text }]}>
            {name} {size}
          </Text>
        ))}
      </Part>
    </ScrollView>
  );
}

function Faded({ picture, on, width }: { picture: Picture; on: Tone; width: number }) {
  return (
    <View style={[styles.faded, { backgroundColor: tone[on].fill }]}>
      <FadedPhoto picture={picture} on={on} width={width} height={200} />
      <Text style={[styles.label, { color: tone[on].text }]}>{on}</Text>
    </View>
  );
}

function Part({ name, inset = false, children }: { name: string; inset?: boolean; children: ReactNode }) {
  return (
    <View style={styles.part}>
      <Text style={[styles.name, styles.in]}>{name}</Text>
      <View style={[styles.parts, inset && styles.in]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.ground },
  in: { paddingHorizontal: edge.phone },
  title: { ...figures, fontSize: text.display.size, lineHeight: text.display.size, color: color.text },
  part: { marginTop: gap.section, gap: gap.wide },
  parts: { gap: gap.block },
  name: { fontFamily: font.text, fontSize: text.body.size, lineHeight: 24, color: color.secondary },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: gap.row, alignItems: 'flex-start' },
  cell: { width: 104 },
  faded: { borderRadius: 33, borderCurve: 'continuous', overflow: 'hidden' },
  label: { ...figures, fontSize: text.name.size, paddingHorizontal: gap.wide, paddingBottom: gap.wide },
});
