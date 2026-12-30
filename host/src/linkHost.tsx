// Opens what a widget's tap or a long-press menu line asks for (links.ts), over the screen the person landed on. Mounted
// once the splash is gone (src/app/_layout.tsx), as PushHost is: a link that launched the app waits for it. Signed out,
// or for a host or venue no longer theirs, nothing opens past where the app landed.
import * as QuickActions from 'expo-quick-actions';
import { type Href, router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { pickHost } from './launch/host';
import { adminHosts, chosen } from './launch/hosts';
import { ask, onLink, readLink, staysPut, where } from './links';
import { kept, PICKED_HOST, signedInAs } from './session';
import { useVenueMove } from './station/state';
import { toTab } from './toTab';
import { thisApp } from './variant';

// The menu line that started the app is in `initial` (on iPhone by our patch), read once as this file loads; from then on
// each one comes as an event, during the splash too. So each opens once, and a new sign-in never opens the first again.
const tapped = (a: QuickActions.Action | undefined) => {
  const go = typeof a?.params?.link === 'string' ? readLink(thisApp.word, a.params.link) : null;
  if (go) ask(go);
};
tapped(QuickActions.initial);
QuickActions.addListener(tapped);

export function LinkHost() {
  const now = useVenueMove();
  const venue = useRef(now);
  venue.current = now;
  const here = usePathname();
  const path = useRef(here);
  path.current = here;
  useEffect(
    () =>
      onLink((go) => {
        const me = signedInAs();
        const picked = kept.get(PICKED_HOST);
        const to = me && where(thisApp.word, me, go, picked);
        if (!to) return;
        const at = venue.current ? venue.current.at : chosen(adminHosts(me), picked)?.id;
        if (staysPut(to, at, path.current)) return;
        if (to.host && to.host !== at) {
          // What's open was for the last one: closed first, so nothing typed there can be saved to this one.
          if (!to.tab && router.canDismiss()) router.dismissAll(); // going to a tab closes it all anyway
          (venue.current?.to ?? pickHost)(to.host); // before the screen, which reads it as it opens
        }
        const { pathname, params } = to.href;
        // Each Find is a new ask, so the scanner already up opens it the second time too.
        const href = { pathname, params: params?.find ? { ...params, find: String(Date.now()) } : params } as Href;
        if (to.tab) toTab(href, path.current);
        else router.navigate(href);
      }),
    [],
  );
  return null;
}
