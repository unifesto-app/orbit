// Rows and cards in columns on a tablet, for Home and Search (owner, 24 Dec 2026).
import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { stoneAt } from './theme';

export const COLUMN = 32; // between a tablet's columns

export const columnOf = (width: number, across: number, gap: number) => Math.floor((width - (across - 1) * gap) / across);

/** Rows or cards `across` a `width`, `gap` apart, those in one line as tall as each other. One across is a plain column,
 * a hairline between its rows when `ruled`. */
export function Columns({ width, across, gap = COLUMN, row, ruled = false, children }: { width: number; across: number; gap?: number; row: number; ruled?: boolean; children: ReactNode }) {
  if (across === 1) {
    return <View style={{ gap: row }}>{ruled ? Children.map(children, (child, i) => <View style={i > 0 && [styles.ruled, { paddingTop: row }]}>{child}</View>) : children}</View>;
  }
  const column = columnOf(width, across, gap);
  return (
    <View style={[styles.columns, { columnGap: gap, rowGap: row }]}>
      {Children.map(children, (child) => (
        <View style={{ width: column }}>{child}</View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', flexWrap: 'wrap' },
  ruled: { borderTopWidth: 1, borderColor: stoneAt(0.08) },
});
