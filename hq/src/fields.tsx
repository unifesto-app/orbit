// Join's fields (sign-in take, approved 22 Nov 2026), shared by Sign in and a paper to sign: a 52-tall round field and
// the six code cells. They draw and take typing only; what a full code does is the screen's.
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { layout } from './ui';

// A field and a code cell: plainly round, Stone at 6% inside a 16% outline, 56% while it has the cursor.
export const BOX = { borderWidth: 1, borderColor: stoneAt(0.16), backgroundColor: stoneAt(0.06) } as const;
export const ON = { borderColor: stoneAt(0.56) } as const;
const CELL = 60;

// A field, plainly round, outlined brighter while it has the cursor. `prefix`: "+91" before a number, past a hairline.
export function Input({ prefix, ...input }: TextInputProps & { prefix?: string }) {
  const [on, setOn] = useState(false);
  return (
    <View style={[styles.box, on && ON]}>
      {prefix && (
        <>
          <Text style={styles.prefix}>{prefix}</Text>
          <View style={styles.divider} />
        </>
      )}
      <TextInput
        style={[styles.boxText, (input.keyboardType === 'phone-pad' || input.keyboardType === 'number-pad') && figures]}
        placeholderTextColor={stoneAt(0.4)}
        selectionColor={color.accent}
        autoCorrect={false}
        {...input}
        onFocus={() => setOn(true)}
        onBlur={() => setOn(false)}
      />
    </View>
  );
}

// The 6-digit code. `onChange` gets digits only, at most six.
export function CodeCells({ value, onChange, autoFocus = false }: { value: string; onChange: (digits: string) => void; autoFocus?: boolean }) {
  const [on, setOn] = useState(autoFocus);
  return (
    // Six round cells drawn from one input laid over them, which takes typing, pasting and the phone's autofill.
    <View>
      {/* Drawing only: screen readers read the input, not each cell. */}
      <View style={styles.cellRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[styles.cell, on && i === Math.min(value.length, 5) && ON]}>
            {value[i] ? <Text style={styles.digit}>{value[i]}</Text> : on && i === value.length && <View style={styles.caret} />}
          </View>
        ))}
      </View>
      <TextInput
        style={styles.hidden}
        accessibilityLabel="6-digit code"
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, 6))}
        onFocus={() => setOn(true)}
        onBlur={() => setOn(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        caretHidden
        autoFocus={autoFocus}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { ...BOX, height: layout.button, paddingHorizontal: 20, borderRadius: layout.button / 2, flexDirection: 'row', alignItems: 'center', gap: 10 },
  boxText: { flex: 1, height: '100%', fontFamily: font.text, fontSize: 16, color: color.text },
  prefix: { ...figures, fontSize: 16, color: color.secondary },
  divider: { width: 1, height: 20, backgroundColor: stoneAt(0.24) },
  cellRow: { flexDirection: 'row', gap: space.small },
  cell: { ...BOX, flex: 1, height: CELL, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  digit: { ...figures, fontSize: 24, color: color.text },
  caret: { width: 2, height: 26, borderRadius: 1, backgroundColor: color.text },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0.01 }, // not 0, which some phones take as not there and skip for autofill
});
