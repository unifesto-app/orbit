// The Door's Live Activity on iPhone: on the lock screen, in the Dynamic Island and, small, on Apple Watch and CarPlay
// (board Event Partner, orbit-widgets, 30 Dec 2026). The Door's widget is widgetLayout.tsx's.
// expo-widgets turns each 'widget' function into text and runs it in the extension, where only @expo/ui's own names
// exist: no hooks, no imports of ours, nothing from this file's scope.
// The whole of it is one link, the one given to start(), so Scan is only drawn.
import { HStack, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { activityBackgroundTint, background, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, progressViewStyle, shapes, tint } from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityComponent } from 'expo-widgets';

import type { DoorNow } from './widgetPlan';

export const doorLayout: LiveActivityComponent<DoorNow> = (door, env) => {
  'widget';
  // @orbit/tokens' and the theme's, by value: a push sends the facts alone. livePlan.test.ts keeps them the same.
  const look = {
    ground: '#8e7ecf',
    ink: '#121215',
    dim: 'rgba(18, 18, 21, 0.88)',
    button: 'rgba(18, 18, 21, 0.84)',
    label: '#dfdad7',
    light: '#dfdad7',
    soft: 'rgba(223, 218, 215, 0.8)',
    pill: 'rgba(223, 218, 215, 0.2)',
    face: 'Inverter-Bold',
  };
  if (!door.title) return { banner: null };
  const count = String(door.in);
  const share = door.of > 0 ? Math.min(door.in / door.of, 1) : 0;
  const old = env.isStale ? `as of ${door.old}` : ''; // iPhone draws it again 15 minutes after the count
  const big = (text: string, size: number, color: string) => (
    <Text modifiers={[font({ family: look.face, size }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.6)]}>{text}</Text>
  );
  // A line of words in the phone's font, its numbers in Inverter.
  const words = (text: string, size: number, color: string) => (
    <Text modifiers={[font({ size }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.7)]}>
      {text.split(/(\d+(?::\d+)?(?: [AP]M)?)/).map((part, i) =>
        i % 2 ? (
          <Text key={i} modifiers={[font({ family: look.face, size })]}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
  const scan = (height: number, color: string) => (
    <Text modifiers={[font({ family: look.face, size: 14 }), foregroundStyle(look.label), lineLimit(1), padding({ horizontal: 16 }), frame({ height }), background(color, shapes.capsule())]}>Scan</Text>
  );
  return {
    banner: (
      <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 16 }), activityBackgroundTint(look.ground)]}>
        <HStack alignment="center" spacing={10}>
          {big(count, 40, look.ink)}
          <VStack alignment="leading" spacing={0}>
            {words(old ? `in of ${door.of}, ${old}` : `in of ${door.of}`, 13, look.dim)}
            {big(door.of > 0 && door.in >= door.of ? 'Everyone’s in' : door.title, 15, look.ink)}
          </VStack>
          <Spacer minLength={0} />
          {scan(40, look.button)}
        </HStack>
        <ProgressView value={share} modifiers={[progressViewStyle('linear'), tint(look.ink)]} />
      </VStack>
    ),
    bannerSmall: (
      <HStack alignment="center" spacing={8} modifiers={[padding({ all: 10 }), activityBackgroundTint(look.ground)]}>
        <VStack alignment="leading" spacing={0}>
          {big(door.title, 14, look.ink)}
          {words(old || `of ${door.of}`, 12, look.dim)}
        </VStack>
        <Spacer minLength={0} />
        <VStack alignment="trailing" spacing={0}>
          {big(count, 24, look.ink)}
          {words('in', 12, look.dim)}
        </VStack>
      </HStack>
    ),
    compactLeading: big(count, 15, look.light),
    compactTrailing: big(`of ${door.of}`, 15, look.light),
    minimal: big(count, 15, look.light),
    expandedLeading: big(count, 24, look.light),
    expandedTrailing: words(`in of ${door.of}`, 13, look.soft),
    expandedBottom: (
      <HStack alignment="center" spacing={12}>
        <VStack alignment="leading" spacing={2}>
          {big(door.title, 17, look.light)}
          {words(old || 'Check-in open', 13, look.soft)}
        </VStack>
        <Spacer minLength={0} />
        {scan(36, look.pill)}
      </HStack>
    ),
  };
};
