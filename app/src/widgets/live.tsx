// The Live Activity on iPhone (boards orbit-widgets, 30 Dec 2026): the next ticket, a slot, or a slot held while it's
// paid for, on the lock screen, in the Dynamic Island, and small on Apple Watch and in the car. As layouts.tsx says, this
// runs as text in the extension: no imports of ours. Its words and times are plan.ts's LiveCard; iOS counts them down.
// iOS draws it anew when the app updates it and once by itself, at `at`, when it goes stale: `on` is from then.
import { HStack, Image, ProgressView, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  activityBackgroundTint,
  aspectRatio,
  background,
  clipped,
  clipShape,
  font,
  foregroundStyle,
  frame,
  labelsHidden,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  multilineTextAlignment,
  padding,
  progressViewStyle,
  resizable,
  shapes,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityEnvironment } from 'expo-widgets';

import type { LiveLook } from './look';
import type { LiveCard } from './plan';

export type LiveProps = LiveLook & LiveCard;

export const liveLayout = (p: LiveProps, env: LiveActivityEnvironment) => {
  'widget';
  if (!p.title) return { banner: null };
  const on = !!env.isStale || Date.now() >= p.at;
  const [from, to] = on ? [p.at, p.end ?? 0] : [p.since, p.at];
  const word = on ? p.then : p.big; // in the countdown's place
  const small = on ? p.thenSmall : p.small;
  const line = (on && p.thenLine) || p.line;
  const name = (text: string, size: number) => <Text modifiers={[font({ family: p.face, size }), foregroundStyle(p.text), lineLimit(1), minimumScaleFactor(0.8)]}>{text}</Text>;
  const dim = (text: string, size: number) => <Text modifiers={[font({ size }), foregroundStyle(p.dim), lineLimit(1), minimumScaleFactor(0.8)]}>{text}</Text>;
  // iOS's own timer takes all the width it's offered, so it gets just its digits': 59:59, or 3:59:59.
  const clock = (size: number) =>
    word ? (
      name(word, size)
    ) : (
      <Text
        timerInterval={{ lower: new Date(from), upper: new Date(to) }}
        modifiers={[
          font({ family: p.face, size }), monospacedDigit(), foregroundStyle(p.text), lineLimit(1), minimumScaleFactor(0.6), multilineTextAlignment('trailing'),
          frame({ width: Math.round(size * (to - Math.max(from, Date.now()) >= 3600000 ? 4.2 : 3)), alignment: 'trailing' }),
        ]}
      />
    );
  // Its own label, the time again, is hidden, and cut off should iOS draw it anyway.
  const bar = word ? null : (
    <ProgressView
      timerInterval={{ lower: new Date(from), upper: new Date(to) }}
      countsDown={!!p.drains}
      modifiers={[progressViewStyle('linear'), labelsHidden(), tint(p.accent), frame({ height: 6, alignment: 'top' }), clipped()]}
    />
  );
  const button = p.button ? (
    <Text modifiers={[font({ family: p.face, size: 14 }), foregroundStyle(p.text), lineLimit(1), padding({ horizontal: 16 }), frame({ height: 36 }), background(p.fill, shapes.capsule())]}>{p.button}</Text>
  ) : null;
  const picture = (size: number, corner: number) =>
    p.photo ? (
      <ZStack modifiers={[clipShape('roundedRectangle', corner)]}>
        <Image uiImage={p.photo} modifiers={[resizable(), aspectRatio({ contentMode: 'fill' }), frame({ width: size, height: size }), clipped()]} />
      </ZStack>
    ) : null;
  const mark = <Image systemName="ticket" size={15} color={p.text} />;
  return {
    banner: (
      <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 16 }), activityBackgroundTint(p.ground)]}>
        <HStack alignment="center" spacing={12}>
          {picture(48, 6)}
          <VStack alignment="leading" spacing={2}>
            {name(p.title, 17)}
            {dim(line, 13)}
          </VStack>
          <Spacer />
          <VStack alignment="trailing" spacing={0}>
            {clock(26)}
            {small ? dim(small, 12) : null}
          </VStack>
        </HStack>
        {bar}
        {(p.foot || p.button) && (p.n || !on) ? (
          <HStack alignment="center" spacing={4}>
            {p.n ? name(String(p.n), 13) : null}
            {p.foot ? dim(p.foot, 13) : null}
            <Spacer />
            {button}
          </HStack>
        ) : null}
      </VStack>
    ),
    bannerSmall: (
      <VStack alignment="leading" spacing={2} modifiers={[padding({ all: 10 }), frame({ maxWidth: 9999, maxHeight: 9999, alignment: 'leading' }), activityBackgroundTint(p.ground)]}>
        {name(p.title, 15)}
        <HStack alignment="firstTextBaseline" spacing={6}>
          {clock(22)}
          {small ? dim(small, 12) : null}
        </HStack>
      </VStack>
    ),
    compactLeading: picture(24, 6) ?? mark,
    compactTrailing: clock(15),
    minimal: picture(22, 11) ?? (word ? mark : clock(11)),
    expandedLeading: picture(36, 8) ?? mark,
    expandedTrailing: clock(20),
    expandedBottom: (
      <HStack alignment="center" spacing={12}>
        <VStack alignment="leading" spacing={2}>
          {name(p.title, 17)}
          {dim((!on && p.big ? p.line : p.under) ?? line, 13)}
        </VStack>
        <Spacer />
        {button}
      </HStack>
    ),
  };
};
