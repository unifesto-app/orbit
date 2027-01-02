// Shared with the host apps since 22 Nov 2026 (host apps plan, decision 14: moved, not copied).
// Here too: Orbit's own Reduce transparency and Reduce motion (Appearance), saved on the phone and read back
// synchronously at launch, as chatUsed.ts is, so the first frame already follows them.
import { forceAccessibility, Glass as PhoneGlass } from '@orbit/mobile/glass';
import { alpha, palette } from '@orbit/tokens';
import Storage from 'expo-sqlite/kv-store';
import { type ComponentProps, createContext, type ReactNode, useContext } from 'react';
import { StyleSheet, View } from 'react-native';

export { BarGlass, DARK_TINT, forceAccessibility, useAccessibility, useForcedAccessibility, usePhoneAccessibility } from '@orbit/mobile/glass';

// Where the phone's glass can't be counted on, everything in it is drawn in its own colours instead, as it is on a phone
// with no glass. On the owner's iPhone nothing made of glass drew in Location's panel (2 Jan 2027): no panel, no buttons,
// only their words over Home. So: whatever grows, or fades in from nothing, over a page.
const Plain = createContext(false);
export const NoGlass = ({ children }: { children: ReactNode }) => <Plain.Provider value={true}>{children}</Plain.Provider>;
export const useNoGlass = () => useContext(Plain);

/** Mobile's Glass, or in `NoGlass` a plain face: `tint`, and the same fine edge it has without glass. */
export function Glass(props: ComponentProps<typeof PhoneGlass>) {
  const plain = useNoGlass();
  if (!plain) return <PhoneGlass {...props} />;
  const { tint = alpha(palette.stone, 0.14), style, ...rest } = props;
  return <View style={[styles.plain, { backgroundColor: tint }, style]} {...rest} />;
}

type Reduce = 'reduceTransparencyChanged' | 'reduceMotionChanged';
const key = (r: Reduce) => `orbit.${r}`;

for (const r of ['reduceTransparencyChanged', 'reduceMotionChanged'] as const) {
  try {
    if (Storage.getItemSync(key(r)) === '1') forceAccessibility(r, true);
  } catch {
    // Unreadable: off, so Orbit follows the phone alone.
  }
}

export function setReduce(r: Reduce, on: boolean) {
  forceAccessibility(r, on);
  try {
    Storage.setItemSync(key(r), on ? '1' : '0');
  } catch {
    // Not saved this time: it holds until the app closes.
  }
}

const styles = StyleSheet.create({ plain: { borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(palette.stone, 0.24) } });
