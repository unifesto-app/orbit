// A line the app builds, with its numbers in nested `figures` Texts and its words in the line's own style (F54).
// Put it inside a Text; it prints the same characters (src/figureRuns.ts).
import { StyleSheet, Text } from 'react-native';

import { figureRuns } from './figureRuns';
import { figures } from './theme';

export const withFigures = (line: string, count?: number) =>
  figureRuns(line, count).map((p, i) => (i % 2 ? <Text key={i} style={styles.num}>{p}</Text> : p));

const styles = StyleSheet.create({ num: { ...figures } });
