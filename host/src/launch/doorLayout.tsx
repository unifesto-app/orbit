// The Door on iPhone: the small widget, and the Live Activity on the lock screen, in the Dynamic Island and, small, on
// Apple Watch and CarPlay (board Event Partner, orbit-widgets, 30 Dec 2026). doorLayout.android.tsx is Android's widget.
// expo-widgets turns each 'widget' function into text and runs it in the extension, where only @expo/ui's own names
// exist: no hooks, no imports of ours, nothing from this file's scope. All else, colours and the font too, comes in props.
// maxWidth and maxHeight 9999: as big as the widget.
import { HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  activityBackgroundTint,
  aspectRatio,
  clipShape,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  padding,
  progressViewStyle,
  resizable,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import type { LiveActivityComponent } from 'expo-widgets';

import type { DoorNow } from './widgetPlan';

export type Look = { ground: string; ink: string; light: string; face: string };
export type DoorProps = { look: Look; door?: DoorNow }; // no door: nothing to show yet

export const doorWidget = ({ look, door }: DoorProps) => {
  'widget';
  if (!door) {
    return (
      <VStack alignment="leading" modifiers={[frame({ maxWidth: 9999, maxHeight: 9999, alignment: 'topLeading' }), containerBackground(look.ground, 'widget')]}>
        <Text modifiers={[font({ family: look.face, size: 18 }), foregroundStyle(look.ink)]}>Open a door in Event Partner</Text>
      </VStack>
    );
  }
  return (
    <VStack
      alignment="leading"
      spacing={0}
      modifiers={[frame({ maxWidth: 9999, maxHeight: 9999, alignment: 'topLeading' }), containerBackground(look.ground, 'widget'), widgetURL(door.link)]}>
      <HStack alignment="firstTextBaseline" spacing={6}>
        <Text modifiers={[font({ family: look.face, size: 44 }), foregroundStyle(look.ink), lineLimit(1), minimumScaleFactor(0.5)]}>{String(door.in)}</Text>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(look.ink), lineLimit(1)]}>{`in of ${door.of}`}</Text>
      </HStack>
      <Spacer />
      <HStack alignment="center" spacing={8}>
        {door.photo ? (
          <Image uiImage={door.photo} modifiers={[resizable(), aspectRatio({ contentMode: 'fit' }), clipShape('roundedRectangle', 6), frame({ height: 48 })]} />
        ) : null}
        <Text modifiers={[font({ family: look.face, size: 15 }), foregroundStyle(look.ink), lineLimit(2), minimumScaleFactor(0.8)]}>{door.title}</Text>
      </HStack>
    </VStack>
  );
};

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
