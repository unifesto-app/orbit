// Opening an HQ page, and the guard round each native page. What opens where, and who opens what, is in routes.ts.
import { Header, styles as ui } from '@orbit/mobile/parts';
import { space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { allowed, target } from './routes';
import { useSession } from './session';
import { NoAccess } from './states';

/** Opens an HQ href (Galaxy's path, with any query) on its screen here. One with nowhere to open is never shown as a
 * link (routes.ts linked), so it does nothing. */
export function openPage(href: string) {
  const to = target(href);
  if (to) router.push(to.native);
}

/** Wraps a native page: `web` is its Galaxy path ("/users/[id]"); a person whose pages don't open it sees No access.
 * Buttons inside use contract's hasPage. */
export function Page({ web, title, children }: { web: string; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  if (allowed(staff, web)) return children;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
      <Header title={title} onBack={back} />
      <NoAccess />
    </View>
  );
}
