// Editor fields, as BroadcastNew3, StaffRole3, StaffInvite3, Slide3 and NotifKinds3 draw them: a text area, a field with
// its label inside, tick lines (choose any), a switch line, and chips (choose one of a few, or a list's filter). The
// fields that open a sheet (a picker, a date) are in sheet.tsx.
import { Glass } from '@orbit/mobile/glass';
import { BOX, Figures, layout, ON } from '@orbit/mobile/parts';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { palette } from '@orbit/tokens';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, type TextInputProps, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Line } from './lines';

/** A text area, 16 on 24, growing with its text from `minHeight` (scrolling inside past `maxHeight`). The placeholder says where the words go ("Reason · kept
 * in their history"); it's the spoken label too. */
export function TextArea({ minHeight = 80, maxHeight, ...input }: TextInputProps & { minHeight?: number; maxHeight?: number }) {
  const [on, setOn] = useState(false);
  return (
    <TextInput
      multiline
      textAlignVertical="top"
      accessibilityLabel={input.placeholder}
      placeholderTextColor={color.secondary}
      selectionColor={color.accent}
      {...input}
      onFocus={() => setOn(true)}
      onBlur={() => setOn(false)}
      style={[s.area, { minHeight, maxHeight }, on && ON]}
    />
  );
}

/** A one-line field with its label inside on the left and what's typed on the right ("Title · Pay by UPI is back").
 * `figure`: a number or money, in Inverter. */
export function TextLine({ label, figure = false, ...input }: TextInputProps & { label: string; figure?: boolean }) {
  const [on, setOn] = useState(false);
  return (
    <View style={[s.field, on && ON]}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.secondary}
        selectionColor={color.accent}
        {...input}
        onFocus={() => setOn(true)}
        onBlur={() => setOn(false)}
        style={[s.fieldInput, figure && figures]}
      />
    </View>
  );
}

/** Fields stacked 8 apart inside the page's margins. */
export function Stack({ children }: { children: ReactNode }) {
  return <View style={s.stack}>{children}</View>;
}

/** A round tick, filled Lilac when on. */
export function Tick({ on }: { on: boolean }) {
  return (
    <View style={[s.tick, on && s.tickOn]}>
      {on && (
        <Svg width={14} height={14} viewBox="0 0 14 14">
          <Path d="M3 7.2l2.6 2.6L11 4.4" fill="none" stroke={color.onAccent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      )}
    </View>
  );
}

/** A line with a tick before its label, for choosing any of a Group's lines (roles, pages, papers). A `value` and the ›
 * when the choice has more to set ("A city · Hyderabad"). */
export function TickLine({ label, on, onPress, value, chevron = false }: { label: string; on: boolean; onPress: () => void; value?: string; chevron?: boolean }) {
  return <Line label={label} value={value} lead={<Tick on={on} />} onPress={onPress} chevron={chevron} checked={on} />;
}

/** A line with a switch on the right (Push, Email; Ask Orbit On). */
export function SwitchLine({ label, sub, value, onValueChange, disabled = false }: { label: string; sub?: string; value: boolean; onValueChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <Line
      label={label}
      sub={sub}
      right={
        <Switch
          value={value}
          onValueChange={onValueChange}
          disabled={disabled}
          accessibilityLabel={label}
          trackColor={{ false: stoneAt(0.16), true: color.accent }}
          ios_backgroundColor={stoneAt(0.16)}
          thumbColor={value ? palette.pearl : palette.stone}
        />
      }
    />
  );
}

export type ChipOption = { key: string; label: string; count?: number };

/** Choose one: a list's status tabs ("Open 5"), scrolling sideways in the page's margins, or `wrap` for a few choices
 * inside a sheet ("3 days", "No end"). The chosen chip is glass. */
export function Chips({ options, value, onChange, wrap = false, spoken }: { options: readonly ChipOption[]; value: string; onChange: (key: string) => void; wrap?: boolean; spoken?: string }) {
  const chips = options.map((o) => {
    const on = o.key === value;
    const text = (
      <Text style={[s.chipText, on && s.chipTextOn]}>
        <Figures>{o.count === undefined ? o.label : `${o.label} ${o.count}`}</Figures>
      </Text>
    );
    return (
      <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} hitSlop={4} style={({ pressed }) => pressed && s.pressed}>
        {on ? <Glass style={[s.chip, s.chipOn]}>{text}</Glass> : <View style={s.chip}>{text}</View>}
      </Pressable>
    );
  });
  return wrap ? (
    <View style={s.wrap} accessibilityRole="tablist" accessibilityLabel={spoken}>
      {chips}
    </View>
  ) : (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.row} contentContainerStyle={s.rowIn} accessibilityRole="tablist" accessibilityLabel={spoken}>
      {chips}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  pressed: { opacity: 0.7 },
  area: { ...BOX, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14, borderRadius: 22, fontFamily: font.text, fontSize: 16, lineHeight: 24, color: color.text },
  field: { ...BOX, minHeight: layout.button, paddingHorizontal: 20, borderRadius: layout.button / 2, flexDirection: 'row', alignItems: 'center', gap: 12 },
  fieldLabel: { flexShrink: 0, fontFamily: font.text, fontSize: 16, color: color.secondary },
  fieldInput: { flex: 1, minHeight: layout.button, fontFamily: font.text, fontSize: 16, color: color.text, textAlign: 'right' },
  stack: { marginHorizontal: layout.side, gap: 8 },
  tick: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: stoneAt(0.4), justifyContent: 'center', alignItems: 'center' },
  tickOn: { backgroundColor: color.accent, borderColor: color.accent },
  row: { marginTop: layout.heading, flexGrow: 0 },
  rowIn: { paddingHorizontal: layout.side, gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: stoneAt(0.12), justifyContent: 'center', overflow: 'hidden' },
  chipOn: { borderColor: stoneAt(0.22) },
  chipText: { fontFamily: font.medium, fontSize: 14, color: color.secondary },
  chipTextOn: { fontFamily: font.label, color: color.text },
});
