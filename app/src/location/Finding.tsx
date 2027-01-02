// Finding you, inside Location's panel (APP55 S23): the button, Stop while it looks, and what Orbit says before the phone
// asks or when location is off. What happens when is looking.ts.
import { palette } from '@orbit/tokens';
import { type ReactNode, useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, Linking, Platform, StyleSheet, View } from 'react-native';

import { Button } from '../look/Button';
import { Line } from '../look/icons';
import { gap, TAP } from '../look/sizes';
import { T } from '../look/T';
import { askLocation, Blocked, locate, locationStatus, setPlace } from '../place';
import { type Finding, finder } from './looking';

const FAILED = 'Couldn’t find where you are. Try again, or pick your city.';
const FOUND = 'Found you';
type Says = { big: string; small: string };
const ASK: Says = { big: 'See what’s on near you', small: 'Orbit uses where you are only while you’re using the app. Your phone asks next.' };
// Each phone calls it something else, and Android keeps it a step further in.
const OFF: Says = {
  big: 'Location is off for Orbit',
  small: Platform.OS === 'android' ? 'In Settings, tap Permissions, then Location. Or pick your city below.' : 'Turn on While using the app in Settings, or pick your city below.',
};
/** What's said in place of where they are, if anything. */
export const findingSays = (now: Finding): Says | undefined => (now === 'ask' || now === 'asking' ? ASK : now === 'off' ? OFF : undefined);

/** Finds them, and sets the place. */
export function useFinding() {
  const [now, say] = useState<Finding>('idle');
  const [does] = useState(() =>
    finder({ status: locationStatus, ask: askLocation, locate: () => locate({ ask: false }), isBlocked: (e) => e instanceof Blocked, found: (name) => setPlace({ ...name, source: 'gps', nearAreas: [] }), say }),
  );
  useEffect(() => () => does.stop(), [does]);
  const off = now === 'off';
  useEffect(() => {
    if (!off) return;
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void does.back());
    return () => sub.remove();
  }, [does, off]);
  // What changed is under the finger or over it, so a screen reader is told.
  const said = findingSays(now);
  const words = said ? `${said.big}. ${said.small}` : now === 'finding' ? 'Locating' : now === 'found' ? FOUND : now === 'failed' ? FAILED : '';
  useEffect(() => {
    if (words) AccessibilityInfo.announceForAccessibility(words);
  }, [words]);
  return { now, ...does };
}

/** What's to tap, for where the finding has got to. */
export function FindingActs({ now, find, go, stop }: Pick<ReturnType<typeof useFinding>, 'now' | 'find' | 'go' | 'stop'>): ReactNode {
  if (now === 'ask' || now === 'asking') return <Button main label="Continue" disabled={now === 'asking'} onPress={() => void go()} />;
  if (now === 'off') return <Button main label="Open Settings" onPress={() => void Linking.openSettings()} />;
  if (now === 'finding')
    return (
      <View style={styles.both}>
        <Button main disabled label="Locating…" onPress={() => {}} />
        <Button label="Stop" says="Stop locating" onPress={stop} />
      </View>
    );
  if (now === 'found')
    return (
      <View style={styles.found}>
        <Line name="tick" size={20} color={palette.pearl} weight={2.4} />
        <T ink={palette.pearl}>{FOUND}</T>
      </View>
    );
  return (
    <>
      <Button main label="Use my current location" onPress={() => void find()} />
      {now === 'failed' && (
        <T ink={palette.pearl} textBreakStrategy="balanced" lineBreakStrategyIOS="push-out" style={styles.failed}>
          {FAILED}
        </T>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  both: { flexDirection: 'row', flexWrap: 'wrap', gap: gap.small },
  found: { minHeight: TAP, flexDirection: 'row', alignItems: 'center', gap: gap.small },
  failed: { marginTop: gap.row },
});
