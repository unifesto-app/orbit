// The icon's long-press menu, and the page a menu line or a widget opens. Mounted once at the root (app/_layout.tsx).
// A tap is held as a push's is (push.tsx): until the app is unlocked and off Delete account, then it opens through
// openPage, so the lock, the staff gate and each page's own check stand in front of it. Without staff access it's dropped.
import type { MyPapers, PmBoard } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import * as QuickActions from 'expo-quick-actions'; // does nothing on a build without its module
import { type Href, router, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { openPage } from '../page';
import { api, useSession } from '../session';
import { board } from '../tickets';
import { menuFor, moveFor, papersOf } from '../widgetPlan';
import { hasWidgets, warn, widgetsSee } from './widgets';

let held: string | null = null;
let can = { signedIn: true, ready: false, staff: false, path: '/', relocks: () => false }; // signed in till known: a tap that starts the app comes first
function go() {
  if (!held) return;
  const href = held;
  const move = moveFor(href, { ...can, ready: can.ready && !can.relocks() });
  if (move === 'wait') return;
  held = null;
  if (move === 'page') openPage(href);
  // The tabs already there, never a second Home. Between tabs dismissTo does nothing: a tab bar doesn't take it.
  if (move === 'tab') router.navigate(href as Href);
  if (move === 'close') router.dismissTo(href as Href);
}
export function openOutside(href: string) {
  held = href;
  go();
}

const ICONS = { search: 'magnifyingglass', tickets: 'checklist', support: 'bubble.left', requests: 'tray', login: 'person.badge.plus' } as const;
const android = Platform.OS === 'android';
let launched = QuickActions.initial; // the line that started the app, opened once (patches/expo-quick-actions@6.0.2.patch)
const onMenu = (a: QuickActions.Action) => typeof a.params?.href === 'string' && openOutside(a.params.href);

/** `ready`: signed in and unlocked. */
export function WidgetHost({ ready, relocks }: { ready: boolean; relocks: () => boolean }) {
  const session = useSession();
  const path = usePathname();
  const signedIn = !!session;
  const staff = session?.me.staff ?? null;
  useEffect(() => {
    can = { signedIn, ready: ready && path !== '/delete', staff: !!staff, path, relocks };
    go();
  }, [signedIn, ready, staff, path, relocks]);
  const menu = JSON.stringify(menuFor(signedIn ? staff : undefined, android));
  useEffect(() => {
    const items = JSON.parse(menu) as ReturnType<typeof menuFor>;
    // Android's icons are drawables of ours (app.json, scripts/shortcuts.cjs).
    const set = async () => QuickActions.setItems(items.map(({ id, title, href }) => ({ id, title, icon: android ? `shortcut_${id}` : (`symbol:${ICONS[id]}` as const), params: { href } })));
    set().catch((e) => warn('menu not set', e));
  }, [menu]);
  useEffect(() => {
    if (launched) onMenu(launched);
    launched = undefined;
    const sub = QuickActions.addListener(onMenu);
    return () => sub.remove();
  }, []);
  return null;
}

/** Their papers to sign, for Your work, whenever a screen has read them. */
export function usePapersSeen({ data, asOf }: { data: MyPapers | null; asOf: Date | null }) {
  useEffect(() => {
    if (data && asOf) widgetsSee({ papers: papersOf(data, asOf.getTime()) });
  }, [data, asOf]);
}

/** What Your work shows, read once as Home opens, on a build with widgets: neither read writes an audit row. */
export function useWorkReads(id: string | null) {
  const on = hasWidgets && id;
  usePapersSeen(useLoad<MyPapers>(on ? `papers|${id}` : null, () => api.authed<MyPapers>('GET', '/me/papers')));
  const { data } = useLoad<PmBoard>(on ? `board|${id}` : null, () => api.authed<PmBoard>('GET', '/galaxy/pm/board'));
  useEffect(() => {
    if (data) board.read(data);
  }, [data]);
}
