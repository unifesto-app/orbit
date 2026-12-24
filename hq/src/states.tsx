// The four states every HQ page shares, as one set: loading, nothing to show, a read that failed (with Try again) and
// No access. A block a header below, its words in the secondary colour; the words are the page's, kept short.
import type { ApiError } from '@orbit/contract';
import { layout, Pill } from '@orbit/mobile/parts';
import { color, font } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <View style={s.state} accessible accessibilityLabel={label} accessibilityState={{ busy: true }}>
      <ActivityIndicator color={color.secondary} />
    </View>
  );
}

/** Nothing to show: "No open threads." */
export function Empty({ text }: { text: string }) {
  return (
    <View style={s.state}>
      <Text style={s.text}>{text}</Text>
    </View>
  );
}

/** A read that failed with nothing to show: the page's words ("Couldn’t load users."), the API's own message under them
 * as it came, and Try again. */
export function Failed({ text, error, onRetry }: { text: string; error?: ApiError | null; onRetry: () => void }) {
  return (
    <View style={s.state} accessibilityLiveRegion="polite">
      <Text style={s.text}>{text}</Text>
      {!!error?.message && <Text style={s.text}>{error.message}</Text>}
      <Pill label="Try again" onPress={onRetry} />
    </View>
  );
}

/** A write the API refused, in its own words, over what's still typed; `onReload` adds Reload (the list as it is now). */
export function Refused({ error, onReload }: { error: ApiError; onReload?: () => void }) {
  return (
    <View style={s.said}>
      <Text style={s.error} accessibilityRole="alert">
        {error.message}
      </Text>
      {onReload && <Pill label="Reload" onPress={onReload} />}
    </View>
  );
}

/** A page this person's roles don't open (page.tsx's guard). */
export function NoAccess() {
  return <Empty text="This page isn’t open to you." />;
}

const s = StyleSheet.create({
  state: { marginTop: layout.block, marginHorizontal: layout.side, minHeight: 120, justifyContent: 'center', alignItems: 'center', gap: layout.heading },
  said: { marginTop: 16, marginHorizontal: layout.side, gap: 12, alignItems: 'flex-start' },
  error: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
  text: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary, textAlign: 'center' },
});
