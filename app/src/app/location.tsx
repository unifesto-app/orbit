// Location (APP55, docs/design/app/location): a panel that grows out of what opened it, over the page. The place now, finding
// you, the twelve biggest cities and every other one. A city tapped is the place at once, and the panel goes back into the
// button, which says it.
import type { City } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { router, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CitySheet } from '../citySheet';
import { Glass } from '../glass';
import type { Place } from '../home/layout';
import { isPicked, panelWidth, placeOf } from '../location/cities';
import { First, PAD } from '../location/First';
import { forgetOpener, openedFrom } from '../location/open';
import { useWhatsOn } from '../location/whatsOn';
import { Button, Round } from '../look/Button';
import { Grow } from '../look/Grow';
import { Line } from '../look/icons';
import { fade, gap } from '../look/sizes';
import { T } from '../look/T';
import { Blocked, locate, locationStatus, setPlace, usePlace } from '../place';

const EDGE = 12; // the panel from the screen's sides and its foot

export default function Location() {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const place = usePlace();
  const on = useWhatsOn();
  const navigation = useNavigation();
  const [from] = useState(openedFrom);
  useEffect(forgetOpener, []);
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const [tall, setTall] = useState<number>();

  const { status, find, stop } = useFind();
  const shut = () => {
    stop();
    setOpen(false);
  };
  const choose = (next: Place) => {
    setPlace(next);
    shut();
  };
  const pick = (c: City) => choose(placeOf(c));

  // This screen and no other: a push may have opened one over it as it closed. Without `target` the top one would go.
  const gone = () => (navigation.canGoBack() ? navigation.dispatch({ type: 'GO_BACK', target: navigation.getState()?.key }) : router.replace('/'));

  const ios = Platform.OS === 'ios';
  const edges = { top: insets.top - (ios ? 4 : 0), bottom: ios ? EDGE : Math.max(EDGE, insets.bottom), side: EDGE };
  return (
    <Grow
      from={from}
      seed={from?.face?.(place)}
      width={panelWidth(window.width)}
      height={all ? window.height : tall}
      edges={edges}
      open={open}
      onShut={shut}
      onGone={gone}
      foot={all ? undefined : (cut) => <Box shade={cut} onPress={() => setAll(true)} />}>
      {all ? (
        <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}>
          <CitySheet title="Your location" chosen={(c) => isPicked(place, c)} onPick={pick} />
        </SafeAreaInsetsContext.Provider>
      ) : (
        <>
          <ScrollView showsVerticalScrollIndicator={false}>
            <View onLayout={(e) => setTall(Math.ceil(e.nativeEvent.layout.height))}>
              <First
                place={place}
                on={on}
                onPick={pick}
                onAll={() => setAll(true)}
                act={
                  <>
                    <Button main label={status === 'locating' ? 'Locating…' : 'Use my current location'} disabled={status === 'locating'} onPress={() => void find((name) => choose({ ...name, source: 'gps', nearAreas: [] }))} />
                    {status === 'failed' && (
                      <T accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.failed}>
                        Couldn’t find where you are. Try again, or pick your city.
                      </T>
                    )}
                  </>
                }
              />
            </View>
          </ScrollView>
          <Round icon="close" label="Close" onPress={shut} style={styles.close} />
        </>
      )}
    </Grow>
  );
}

// Finding where the phone is. An answer that comes after it's been stopped, or after the panel has gone, is let go.
function useFind() {
  const [status, setStatus] = useState<'idle' | 'locating' | 'failed'>('idle');
  const turn = useRef(0);
  const stop = () => {
    turn.current++;
    setStatus('idle');
  };
  useEffect(() => () => void turn.current++, []);
  // Allowed already: find it now. Not yet, or blocked: Orbit's sheet says why first (src/app/allow.tsx).
  const allow = (kind: 'location' | 'location-off') => {
    stop();
    router.navigate({ pathname: '/allow', params: { kind, from: 'location' } });
  };
  const find = async (onFound: (name: Awaited<ReturnType<typeof locate>>) => void) => {
    const mine = ++turn.current;
    const late = () => mine !== turn.current;
    setStatus('locating');
    try {
      const now = await locationStatus();
      if (late()) return;
      if (now !== 'on') return allow(now === 'ask' ? 'location' : 'location-off');
      const name = await locate({ ask: false });
      if (!late()) onFound(name);
    } catch (e) {
      if (late()) return;
      if (e instanceof Blocked) allow('location-off'); // turned off between the two reads
      else setStatus('failed');
    }
  };
  return { status, find, stop };
}

/** The box at the foot, which opens every city. `shade`: what's behind it goes dark, as there's more under it. */
function Box({ shade, onPress }: { shade: boolean; onPress: () => void }) {
  return (
    <>
      {shade && <View style={styles.shade} />}
      <Pressable onPress={onPress} accessibilityRole="search" accessibilityLabel="City, area or state" style={({ pressed }) => pressed && styles.pressed}>
        <Glass tint={alpha(BOX, 0.92)} style={styles.field}>
          <Line name="search" size={20} color={palette.pearl} weight={2} />
          <T line={1.3} ink={alpha(palette.pearl, 0.8)} numberOfLines={1} style={styles.says}>
            City, area or state
          </T>
        </Glass>
      </Pressable>
    </>
  );
}
const BOX = '#26252c';
const UNDER = '#1d1c25';

const styles = StyleSheet.create({
  close: { position: 'absolute', top: PAD.top, right: PAD.side },
  failed: { marginTop: gap.row },
  shade: { position: 'absolute', left: -16, right: -16, bottom: -16, height: 120, pointerEvents: 'none', backgroundImage: `linear-gradient(180deg, ${fade(UNDER, 0, 0.97, (t) => `${t * 55}%`, 4)})` },
  field: { height: 52, borderRadius: 26, paddingHorizontal: gap.part, flexDirection: 'row', alignItems: 'center', gap: 10 },
  says: { flexShrink: 1 },
  pressed: { opacity: 0.8 },
});
