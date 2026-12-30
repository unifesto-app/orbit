// The next booking due, as Play Partner's Live Activity on iPhone: on the lock screen, in the Dynamic Island and, small, on
// Apple Watch and CarPlay (board Play Partner, orbit-widgets, 30 Dec 2026). Its words are widgetPlan.ts dueNow's; this
// only draws them. As in doorLayout.tsx, nothing from outside the function exists where it runs, "$ink" and the like are
// filled in by liveActivity.ts, and the whole of it is one link, so Open is only drawn.
import { HStack, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { activityBackgroundTint, background, clipped, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, monospacedDigit, multilineTextAlignment, padding, progressViewStyle, shapes, tint } from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityComponent } from 'expo-widgets';

import type { DueNow } from './widgetPlan';

export const dueLayout: LiveActivityComponent<DueNow> = (due, env) => {
  'widget';
  if (!due.title) return { banner: null };
  const stale = !!env.isStale; // iPhone drew it again by itself: the start or the end went by, or what it says got 15 minutes old
  const past = due.past || stale;
  const small = stale ? due.laterSmall : due.small;
  const foot = due.foot && !stale ? due.foot : due.aged ? `${due.aged} ${due.old}` : '';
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
  // The system's own timer: down to the start and held at 0:00, then up from it and held at the end. It takes all the
  // room it's offered, so its width is set.
  const number = (size: number, width: number, color: string) =>
    !small ? null : due.big ? (
      big(due.big, size, color)
    ) : (
      <Text
        timerInterval={past ? { lower: new Date(due.start), upper: new Date(due.end) } : { lower: new Date(due.opens), upper: new Date(due.start) }}
        countsDown={!past}
        modifiers={[font({ family: '$face', size }), monospacedDigit(), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.6), multilineTextAlignment('trailing'), frame({ width, alignment: 'trailing' })]}
      />
    );
  // Check-in's 15 minutes fill by themselves. SwiftUI puts a second timer under that bar, so all but the bar is cut off.
  const bar =
    due.share > 0 ? (
      <ProgressView value={due.share} modifiers={[progressViewStyle('linear'), tint('$fill')]} />
    ) : !past && !due.big ? (
      <ProgressView timerInterval={{ lower: new Date(due.opens), upper: new Date(due.start) }} countsDown={false} modifiers={[progressViewStyle('linear'), tint('$fill'), frame({ height: 6, alignment: 'top' }), clipped()]} />
    ) : null;
  const open = (color: string) => (
    <Text modifiers={[font({ family: '$face', size: 14 }), foregroundStyle('$label'), lineLimit(1), padding({ horizontal: 16 }), frame({ height: 36 }), background(color, shapes.capsule())]}>Open</Text>
  );
  return {
    banner: (
      <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 16 }), activityBackgroundTint('$ground')]}>
        <HStack alignment="center" spacing={12}>
          <VStack alignment="leading" spacing={2}>
            {big(stale ? due.laterTitle : due.title, 18, '$ink')}
            {words(due.line, 13, '$dim')}
          </VStack>
          <Spacer minLength={0} />
          {small ? (
            <VStack alignment="trailing" spacing={0}>
              {number(26, 96, '$ink')}
              {words(small, 12, '$dim')}
            </VStack>
          ) : null}
        </HStack>
        {bar}
        {foot ? (
          <HStack alignment="center" spacing={12}>
            {words(foot, 13, '$dim')}
            <Spacer minLength={0} />
            {open('$button')}
          </HStack>
        ) : null}
      </VStack>
    ),
    bannerSmall: (
      <HStack alignment="center" spacing={8} modifiers={[padding({ all: 10 }), activityBackgroundTint('$ground')]}>
        <VStack alignment="leading" spacing={0}>
          {big(stale && !small ? due.laterTitle : due.name, 14, '$ink')}
          {words(past && foot ? foot : due.hours, 12, '$dim')}
        </VStack>
        <Spacer minLength={0} />
        {small ? (
          <VStack alignment="trailing" spacing={0}>
            {number(22, 68, '$ink')}
            {words(small, 12, '$dim')}
          </VStack>
        ) : null}
      </HStack>
    ),
    compactLeading: big(due.name, 15, '$light'),
    compactTrailing: number(15, 48, '$light'),
    minimal: small ? number(13, 36, '$light') : big(due.name, 13, '$light'),
    expandedLeading: big(due.name, 16, '$light'),
    expandedTrailing: number(18, 72, '$light'),
    expandedBottom: (
      <HStack alignment="center" spacing={12}>
        <VStack alignment="leading" spacing={2}>
          {big(stale && due.past ? due.laterTitle : due.head, 17, '$light')}
          {words(foot || due.line, 13, '$soft')}
        </VStack>
        <Spacer minLength={0} />
        {open('$pill')}
      </HStack>
    ),
  };
};
