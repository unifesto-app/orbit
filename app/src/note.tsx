// The note where there are no tabs (APP55 S24): a bar that comes up only to say it, on the keyboard when that's up. On Home
// and Search the tab bar has it instead (look/TabBar.tsx). Mounted once, at the root (src/app/_layout.tsx).
// On iOS it's drawn in a window of its own over everything, sheets included (react-native-screens' FullWindowOverlay), and
// only while a note shows; not modal, so VoiceOver still reaches the screen.
import { useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

import { NoGlass } from './glass';
import { Bar } from './look/Bar';
import { hideNote, noteTapped, type Shown, useIsNoteInTabs, useNote, useNoteStays, useNoteUnder, useWatchAssisted } from './notes';
import { useLessMotion } from './useLayout';
import { layoutOf, START } from './window';

export { hideNote, type Note, sayIt, showNote } from './notes';

const WIDE = 560; // on a tablet, in the middle and clear of the tabs

export function NoteHost() {
  const note = useNote();
  const inTabs = useIsNoteInTabs();
  const stays = useNoteStays();
  const under = useNoteUnder();
  const { width } = useWindowDimensions();
  const still = useLessMotion();
  useWatchAssisted();
  // The one that's up, and after it's gone the one still going down.
  const now = inTabs ? null : note;
  const [drawn, setDrawn] = useState<Shown | null>(now);
  if (now && now !== drawn) setDrawn(now);
  if (!drawn) return null;
  const { action } = drawn;
  const body = (
    <NoGlass>
      <Bar
        key={drawn.id}
        note
        still={still}
        big={drawn.text}
        small={drawn.small}
        acts={action && [{ label: action.label, main: action.main, onPress: () => noteTapped(drawn) }]}
        onClose={stays ? hideNote : undefined}
        over={under}
        place={layoutOf(width).rail ? { left: Math.max(START, (width - WIDE) / 2), width: WIDE } : undefined}
        leaving={!now}
        onGone={() => setDrawn((d) => (d === drawn ? null : d))}
      />
    </NoGlass>
  );
  return Platform.OS === 'ios' ? <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>{body}</FullWindowOverlay> : body;
}
