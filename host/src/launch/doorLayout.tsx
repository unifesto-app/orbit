// The Door's Live Activity on iPhone: on the lock screen, in the Dynamic Island and, small, on Apple Watch and CarPlay
// (board Event Partner, orbit-widgets, 30 Dec 2026). The Door's widget is widgetLayout.tsx's.
// expo-widgets turns each 'widget' function into text and runs it in the extension, where only @expo/ui's own names
// exist: no hooks, no imports of ours, nothing from this file's scope. All else, colours and the font too, comes in props.
import { HStack, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  activityBackgroundTint,
  font,
  foregroundStyle,
  lineLimit,
  minimumScaleFactor,
  padding,
  progressViewStyle,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityComponent } from 'expo-widgets';

import type { DoorNow } from './widgetPlan';

export type Look = { ground: string; ink: string; light: string; face: string };
export type DoorProps = { look: Look; door?: DoorNow };

// Its tap is the link given to start(), so nothing here sets one. The island's ground is always black: words in Stone.
export const doorActivity: LiveActivityComponent<DoorProps> = ({ look, door }) => {
  'widget';
  if (!door) return { banner: null };
  const count = String(door.in);
  const share = door.of > 0 ? Math.min(door.in / door.of, 1) : 0;
  return {
    banner: (
      <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 16 }), activityBackgroundTint(look.ground)]}>
        <HStack alignment="center" spacing={10}>
          <Text modifiers={[font({ family: look.face, size: 40 }), foregroundStyle(look.ink), lineLimit(1)]}>{count}</Text>
          <VStack alignment="leading" spacing={0}>
            <Text modifiers={[font({ size: 13 }), foregroundStyle(look.ink), lineLimit(1)]}>{`in of ${door.of}`}</Text>
            <Text modifiers={[font({ family: look.face, size: 15 }), foregroundStyle(look.ink), lineLimit(1)]}>{door.title}</Text>
          </VStack>
          <Spacer />
        </HStack>
        <ProgressView value={share} modifiers={[progressViewStyle('linear'), tint(look.ink)]} />
      </VStack>
    ),
    bannerSmall: (
      <HStack alignment="firstTextBaseline" spacing={6} modifiers={[padding({ all: 10 }), activityBackgroundTint(look.ground)]}>
        <Text modifiers={[font({ family: look.face, size: 28 }), foregroundStyle(look.ink), lineLimit(1)]}>{count}</Text>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(look.ink), lineLimit(1)]}>{`in of ${door.of}`}</Text>
      </HStack>
    ),
    compactLeading: <Text modifiers={[font({ family: look.face, size: 15 }), foregroundStyle(look.light)]}>{count}</Text>,
    compactTrailing: <Text modifiers={[font({ family: look.face, size: 15 }), foregroundStyle(look.light)]}>{`of ${door.of}`}</Text>,
    minimal: <Text modifiers={[font({ family: look.face, size: 13 }), foregroundStyle(look.light), minimumScaleFactor(0.6)]}>{count}</Text>,
    expandedLeading: <Text modifiers={[font({ family: look.face, size: 32 }), foregroundStyle(look.light), lineLimit(1)]}>{count}</Text>,
    expandedTrailing: <Text modifiers={[font({ size: 13 }), foregroundStyle(look.light), lineLimit(1)]}>{`in of ${door.of}`}</Text>,
    expandedBottom: (
      <VStack alignment="leading" spacing={8}>
        <Text modifiers={[font({ family: look.face, size: 15 }), foregroundStyle(look.light), lineLimit(1)]}>{door.title}</Text>
        <ProgressView value={share} modifiers={[progressViewStyle('linear'), tint(look.ground)]} />
      </VStack>
    ),
  };
};
