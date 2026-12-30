// Opens what a widget's tap or a long-press menu line asks for (links.ts), over the screen the person landed on. Mounted
// once the splash is gone (src/app/_layout.tsx), as PushHost is: a link that launched the app waits for it. Signed out,
// or for a host or venue no longer theirs, nothing opens past where the app landed.
import * as QuickActions from 'expo-quick-actions';
import { type Href, router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { pickHost } from './launch/host';
import { ask, type Go, onLink, readLink, where } from './links';
import { kept, PICKED_HOST, signedInAs } from './session';
import { useSetSeat } from './station/state';
import { isStation, thisApp } from './variant';

let launched = false; // the menu line that launched the app opens once

export function LinkHost() {
  const now = useSetSeat();
  const setSeat = useRef(now);
  setSeat.current = now;
  useEffect(() => {
    const open = (go: Go) => {
      const me = signedInAs();
      const to = me && where(thisApp.word, me, go, kept.get(PICKED_HOST));
      if (!to) return;
      if (to.host) (isStation ? setSeat.current : pickHost)?.(to.host); // before the screen, which reads it as it opens
      if (to.tab) router.dismissTo(to.href as Href);
      else router.navigate(to.href as Href);
    };
    const off = onLink(open);
    const tapped = (a: QuickActions.Action | undefined) => {
      const go = typeof a?.params?.link === 'string' ? readLink(thisApp.word, a.params.link) : null;
      if (go) ask(go);
    };
    if (!launched) tapped(QuickActions.initial);
    launched = true;
    const sub = QuickActions.addListener(tapped);
    return () => {
      off();
      sub.remove();
    };
  }, []);
  return null;
}
