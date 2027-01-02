// What's been hidden from For you this week while it's being looked at (APP54 S20). The API's next answer leaves it out, so
// its place in the list is held here: a line stands there for ten seconds with Undo, and then the list closes up.
import { useEffect, useRef, useState } from 'react';
import { LayoutAnimation } from 'react-native';

import { time } from '../look/motion';
import { hideHere } from '../session';
import { useLessMotion } from '../useLayout';
import type { Pick } from './ForYou';

export type Gone = { pick: Pick; at: number; kind: 'events' | 'hosts'; id: string; says: string };
const STAYS = 10_000;

export function useGone() {
  const still = useLessMotion();
  const [gone, setGone] = useState<readonly Gone[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach(clearTimeout);
  }, []);
  const settle = () => {
    if (!still) LayoutAnimation.configureNext(LayoutAnimation.create(time.shake, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
  };
  const drop = (g: Gone) => {
    settle();
    clearTimeout(timers.current.get(g.pick.event.id));
    setGone((all) => all.filter((x) => x.pick.event.id !== g.pick.event.id));
  };
  return {
    gone,
    hide(g: Gone) {
      settle();
      hideHere(g.kind, g.id, true);
      setGone((all) => [...all, g]);
      timers.current.set(g.pick.event.id, setTimeout(() => drop(g), STAYS));
    },
    undo(g: Gone) {
      hideHere(g.kind, g.id, false);
      drop(g);
    },
  };
}
