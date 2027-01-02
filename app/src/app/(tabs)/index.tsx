// Home (APP54, docs/design/app/home): a stack of passes, each an event in its hour's colour, soonest first, and the sections
// under it. What it reads is src/home/useHome.ts, what's in the stack src/home/passes.ts, and each section has its own file
// beside them.
import { useMemo, useState } from 'react';
import { Animated, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventPass } from '../../home/EventPass';
import { Header, headerHeight } from '../../home/Header';
import { MorePass, moreTitle } from '../../home/MorePass';
import { passHeight, stackOf } from '../../home/passes';
import { Stack } from '../../home/Stack';
import { useHome } from '../../home/useHome';
import { startWords } from '../../home/words';
import { edge, gap, grownBy, hourOf } from '../../look/sizes';
import { Failed, Waiting } from '../../rows';
import { useViewer } from '../../session';
import { useTabBarScroll, useTabTop } from '../../tabBar';
import { color } from '../../theme';
import { useLayout } from '../../useLayout';

/** Where things stand on Home: the header, the stack, and the columns on a wide tablet. */
function useRoom() {
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const { width, rail, start, margin, columns } = useLayout();
  const two = columns === 2;
  const row = insets.top + (rail ? gap.row : Platform.OS === 'android' ? gap.small : gap.hair);
  const head = row + headerHeight(fontScale);
  const inner = width - start - margin;
  const pass = rail ? (two ? Math.min(600, Math.round(inner * 0.54)) : inner) : width - 2 * edge.pass;
  const front = head + gap.row + 20; // the front pass: the two behind stand out over it
  // Under the tabs the bottom safe area has the bar in it, and on the left edge only the phone's own.
  const foot = height - insets.bottom + (rail ? insets.bottom : 0);
  const tall = passHeight({ top: front, foot, pocket: false, grown: grownBy(fontScale), beside: two });
  return { rail, two, start, margin, inner, row, head, pass, front, tall, side: rail ? start : edge.pass, bottom: insets.bottom + gap.apart };
}

export default function Home() {
  const home = useHome();
  const { now, place, page, events, everywhere, hostOf, mine, promoted } = home;
  const me = useViewer();
  const room = useRoom();
  const fold = useTabBarScroll(); // folds the tab bar on the way down
  const top = useTabTop('index');
  const [y] = useState(() => new Animated.Value(0));
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true, listener: fold }), [fold, y]);
  const under = useMemo(() => y.interpolate({ inputRange: [0, 24], outputRange: [0, 1], extrapolate: 'clamp' }), [y]);

  const stack = stackOf(events, now, promoted);
  const items = stack.map((p) =>
    p.kind === 'event'
      ? { key: p.event.id, on: hourOf(Date.parse(p.event.startsAt)), says: `${p.event.title}, ${startWords(Date.parse(p.event.startsAt), now)}` }
      : { key: `more ${p.day}`, on: 'ink' as const, says: moreTitle(p.rest, now) },
  );
  const size = { width: room.pass, height: room.tall };
  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        ref={top}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        contentContainerStyle={{ paddingTop: room.front - 20, paddingBottom: room.bottom }}>
        {stack.length > 0 && (
          <View style={{ marginLeft: room.side, width: room.pass }}>
            <Stack {...size} items={items}>
              {stack.map((p, i) => {
                if (p.kind === 'event') return <EventPass key={p.event.id} {...size} event={p.event} host={hostOf(p.event)} now={now} city={everywhere} ticket={mine.get(p.event.id)?.id} promoted={promoted(p.event)} />;
                const after = stack[i + 1];
                return <MorePass key={`more ${p.day}`} {...size} rest={p.rest} now={now} after={after?.kind === 'event' ? Date.parse(after.event.startsAt) : undefined} />;
              })}
            </Stack>
          </View>
        )}
        {!page.data && (
          <View style={{ marginLeft: room.start, marginRight: room.margin }}>{page.loading || !page.error ? <Waiting /> : <Failed message={page.error.message} retry={page.reload} />}</View>
        )}
      </Animated.ScrollView>
      <Header place={place} signedIn={me.signedIn} initial={me.initial} top={room.row} left={room.start} right={room.margin} under={under} />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: color.ground } });
