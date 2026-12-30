// The Door's Live Activity on iPhone: on the lock screen, in the Dynamic Island and, small, on Apple Watch and CarPlay
// (board Event Partner, orbit-widgets, 30 Dec 2026). The Door's widget is widgetLayout.tsx's.
// expo-widgets turns each 'widget' function into text and runs it in the extension, where only @expo/ui's own names
// exist: no hooks, no imports of ours, nothing from this file's scope. "$ink" and the like are filled in by liveActivity.ts.
// The whole of it is one link, the one given to start(), so Scan is only drawn.
import { HStack, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { activityBackgroundTint, background, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, progressViewStyle, shapes, tint } from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityComponent } from 'expo-widgets';

import type { DoorNow } from './widgetPlan';

export const doorLayout: LiveActivityComponent<DoorNow> = (door, env) => {
  'widget';
  if (!door.title) return { banner: null };
  const count = String(door.in);
  const share = door.of > 0 ? Math.min(door.in / door.of, 1) : 0;
  const old = env.isStale ? `as of ${door.old}` : ''; // iPhone draws it again 15 minutes after the count
  const big = (text: string, size: number, color: string) => (
    <Text modifiers={[font({ family: '$face', size }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.6)]}>{text}</Text>
  );
  // A line of words in the phone's font, its numbers in Inverter.
  const words = (text: string, size: number, color: string) => (
    <Text modifiers={[font({ size }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.7)]}>
      {text.split(/(\d+(?::\d+)?(?: [AP]M)?)/).map((part, i) =>
        i % 2 ? (
          <Text key={i} modifiers={[font({ family: '$face', size })]}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
  const scan = (height: number, color: string) => (
    <Text modifiers={[font({ family: '$face', size: 14 }), foregroundStyle('$label'), lineLimit(1), padding({ horizontal: 16 }), frame({ height }), background(color, shapes.capsule())]}>Scan</Text>
  );
  return {
    banner: (
      <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 16 }), activityBackgroundTint('$ground')]}>
        <HStack alignment="center" spacing={10}>
          {big(count, 40, '$ink')}
          <VStack alignment="leading" spacing={0}>
            {words(old ? `in of ${door.of}, ${old}` : `in of ${door.of}`, 13, '$dim')}
            {big(door.of > 0 && door.in >= door.of ? 'Everyone’s in' : door.title, 15, '$ink')}
          </VStack>
          <Spacer minLength={0} />
          {scan(40, '$button')}
        </HStack>
        <ProgressView value={share} modifiers={[progressViewStyle('linear'), tint('$ink')]} />
      </VStack>
    ),
    bannerSmall: (
      <HStack alignment="center" spacing={8} modifiers={[padding({ all: 10 }), activityBackgroundTint('$ground')]}>
        <VStack alignment="leading" spacing={0}>
          {big(door.title, 14, '$ink')}
          {words(old || `of ${door.of}`, 12, '$dim')}
        </VStack>
        <Spacer minLength={0} />
        <VStack alignment="trailing" spacing={0}>
          {big(count, 24, '$ink')}
          {words('in', 12, '$dim')}
        </VStack>
      </HStack>
    ),
    compactLeading: big(count, 15, '$light'),
    compactTrailing: big(`of ${door.of}`, 15, '$light'),
    minimal: big(count, 15, '$light'),
    expandedLeading: big(count, 24, '$light'),
    expandedTrailing: words(`in of ${door.of}`, 13, '$soft'),
    expandedBottom: (
      <HStack alignment="center" spacing={12}>
        <VStack alignment="leading" spacing={2}>
          {big(door.title, 17, '$light')}
          {words(old || 'Check-in open', 13, '$soft')}
        </VStack>
        <Spacer minLength={0} />
        {scan(36, '$pill')}
      </HStack>
    ),
  };
};
