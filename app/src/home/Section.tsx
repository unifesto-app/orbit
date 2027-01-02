// A section on Home, as every one of them stands (APP54 S19): its title, 32 over what it heads, and the next one 112 down.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { gap } from '../look/sizes';
import { T } from '../look/T';

export function Section({ title, under, children }: { title: string; under?: ReactNode; children: ReactNode }) {
  return (
    <View>
      <T size="title" accessibilityRole="header">
        {title}
      </T>
      {under}
      <View style={styles.body}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({ body: { marginTop: gap.far } });
