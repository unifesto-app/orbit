// Account's pages. On a phone each is its own screen, pushed from the menu (src/app/account/index.tsx). In a window 600
// or wider the menu stays at the left with the page that's open at the right (owner, 24 Dec 2026). Every page draws the
// menu beside itself rather than sitting in a navigator nested in the app's: so a link to any page works at every width,
// the phone keeps its pushes, and Account's sheets stay the root stack's (src/app/_layout.tsx, where these pages fade on
// a tablet: the menu is the same in both, so only the page changes).
import { alpha, palette } from '@orbit/tokens';
import { type Href, router, useNavigation } from 'expo-router';
import { type ComponentProps, useState } from 'react';
import { Alert, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '../glass';
import { Icon, type IconName } from '../icons';
import { LocationRow } from '../location/open';
import { BackBar, goBack } from '../rows';
import { keepAccount, needsAccount, useSession } from '../session';
import { color, figures, font, space } from '../theme';
import { useLayout } from '../useLayout';
import { AccountFoot, LogOut } from './foot';
import { Page, Pill } from './kit';
import { Photo } from './profile';
import { accountDepth, day, menuWidth, year } from './rules';

type Item = { label: string; icon: IconName; to: Href; signedOut?: true };
// What Account opens, as it's grouped on the phone and in the menu. `signedOut`: it works without an account.
const MENU: { title: string; items: Item[] }[] = [
  {
    title: 'Your events',
    items: [
      { label: 'Tickets', icon: 'ticket', to: '/account/tickets' },
      { label: 'Saved', icon: 'star', to: '/account/saved' },
      { label: 'Following', icon: 'following', to: '/account/following' },
      { label: 'History', icon: 'history', to: '/account/history' },
    ],
  },
  {
    title: 'Money',
    items: [
      { label: 'Transactions', icon: 'receipt', to: '/account/transactions' },
      { label: 'Refunds', icon: 'refund', to: '/account/refunds' },
      { label: 'Payment methods', icon: 'card', to: '/account/payment' },
    ],
  },
  {
    title: 'Settings',
    items: [
      { label: 'Notifications', icon: 'bell', to: '/account/notifications' },
      { label: 'Interests', icon: 'interests', to: '/account/interests' },
      { label: 'Location', icon: 'pin', to: '/location', signedOut: true },
      { label: 'Appearance', icon: 'moon', to: '/account/appearance', signedOut: true },
      { label: 'Permissions', icon: 'shield', to: '/account/permissions', signedOut: true },
    ],
  },
  {
    // No Hosting group (owner, 16 Nov 2026: "even remove the hosting"): the app is the people side only.
    title: 'Account',
    items: [
      { label: 'Sign-in and security', icon: 'key', to: '/account/security' },
      { label: 'Delete account', icon: 'trash', to: '/account/delete' },
    ],
  },
  {
    title: 'Help',
    items: [
      { label: 'Help and support', icon: 'help', to: '/account/help', signedOut: true },
      // One Legal row in place of a row per page (owner, 19 Nov 2026: "add Legal Modal instead of many").
      { label: 'Legal', icon: 'terms', to: '/legal', signedOut: true },
    ],
  },
];

/** The menu's groups for someone signed in, or out: a group with nothing in it goes. */
export const menuFor = (signedIn: boolean) =>
  MENU.map((g) => ({ ...g, items: g.items.filter((i) => signedIn || i.signedOut) })).filter((g) => g.items.length > 0);

/** Keep my account, on an account set to be deleted. */
export const KeepAccount = () => <Pill label="Keep my account" size="small" onPress={() => void keepAccount().then((m) => m && Alert.alert(m))} />;

/** A page of Account. `at` is the menu's row it's under, if any; `sub` a page opened from that one, so Back goes there. */
export function AccountPage({ at, sub = false, ...page }: Omit<ComponentProps<typeof Page>, 'pane'> & { at?: Href; sub?: boolean }) {
  const { width, layout } = useLayout();
  const nav = useNavigation();
  // Out of Account in one go, whichever of its pages were opened on the way (on a phone since unfolded, say).
  const leave = () => {
    keepY(0); // the next visit starts at the menu's top
    const names = (nav.getState()?.routes ?? []).map((r) => r.name);
    const depth = accountDepth(names);
    if (depth > 0 && depth < names.length) router.dismiss(depth);
    else goBack();
  };
  return (
    <View style={styles.split}>
      {layout !== 'phone' && <Menu width={menuWidth(width)} at={at} sub={sub} onBack={sub ? goBack : leave} />}
      <Page {...page} pane={layout !== 'phone'} />
    </View>
  );
}

// How far the menu was scrolled, so the next page's opens at the same place.
let menuY = 0;
const keepY = (y: number) => {
  menuY = y;
};

function Menu({ width, at, sub, onBack }: { width: number; at?: Href; sub: boolean; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const [start] = useState(() => menuY);
  const [scrollY] = useState(() => new Animated.Value(start));
  // A page of Account takes this one's place; a sheet opens over it. The one that's open stays as it is.
  const open = (to: Href) => () => {
    if (!String(to).startsWith('/account/')) router.push(to);
    else if (to !== at || sub) router.dismissTo(to);
  };
  return (
    <View style={[styles.menu, { width }]}>
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentOffset={{ x: 0, y: start }}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: ({ nativeEvent: n }: { nativeEvent: { contentOffset: { y: number } } }) => keepY(n.contentOffset.y),
        })}
        contentContainerStyle={[styles.menuIn, { paddingTop: insets.top + 80, paddingBottom: insets.bottom + space.big }]}>
        {me ? (
          <Pressable
            onPress={open('/account/profile')}
            accessibilityRole="button"
            accessibilityLabel={`${me.name}, your profile`}
            accessibilityState={{ selected: at === '/account/profile' }}
            style={({ pressed }) => [styles.me, pressed && styles.pressed]}>
            <Photo me={me} size={56} />
            <View style={styles.grow}>
              <Text style={styles.name} numberOfLines={1}>{me.name}</Text>
              <Text style={styles.since}>Since <Text style={styles.num}>{year(me.since)}</Text></Text>
            </View>
          </Pressable>
        ) : (
          <View style={[styles.me, styles.out]}>
            <Text style={[styles.name, styles.grow]}>Your account</Text>
            <Pill label="Sign in" size="small" onPress={() => needsAccount()} />
          </View>
        )}
        {menuFor(!!me).map((g) => (
          <View key={g.title}>
            <Text style={styles.title} accessibilityRole="header">{g.title}</Text>
            {g.items.map((i) =>
              i.to === '/account/delete' && me?.deletionDue ? (
                <View key={i.label} style={styles.due}>
                  <Text style={styles.label}>Deleted on {day(me.deletionDue)}</Text>
                  <KeepAccount />
                </View>
              ) : i.to === '/location' ? (
                <LocationRow key={i.label}>{(grow) => <MenuRow item={i} on={false} onPress={grow} />}</LocationRow>
              ) : (
                <MenuRow key={i.label} item={i} on={i.to === at} onPress={open(i.to)} />
              ),
            )}
          </View>
        ))}
        {me && <LogOut />}
        <AccountFoot />
      </Animated.ScrollView>
      <BackBar scrollY={scrollY} dark onBack={onBack} />
    </View>
  );
}

function MenuRow({ item, on, onPress }: { item: Item; on: boolean; onPress: () => void }) {
  const face = (
    <>
      <Icon name={item.icon} size={22} color={color.text} />
      <Text style={[styles.label, styles.grow]} numberOfLines={2}>{item.label}</Text>
    </>
  );
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={({ pressed }) => pressed && styles.pressed}>
      {on ? <Glass style={styles.row}>{face}</Glass> : <View style={styles.row}>{face}</View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  split: { flex: 1, flexDirection: 'row', backgroundColor: color.ground },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  // Iris from its top corner, and a hairline between it and the page.
  menu: { borderRightWidth: 1, borderRightColor: color.border, backgroundImage: `radial-gradient(ellipse 90% 40% at 0% 0%, ${alpha(palette.iris, 0.2)} 0%, ${alpha(palette.iris, 0)} 100%)` },
  menuIn: { paddingLeft: 26, paddingRight: 20, gap: 22 },
  me: { paddingLeft: 14, flexDirection: 'row', alignItems: 'center', gap: 14 },
  out: { minHeight: 44 },
  name: { fontFamily: font.title, fontSize: 19, lineHeight: 24, color: color.text },
  since: { marginTop: 2, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  num: { ...figures },
  title: { marginLeft: 14, marginBottom: space.small, fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  row: { minHeight: 44, paddingHorizontal: 14, borderCurve: 'continuous', borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  due: { minHeight: 44, paddingHorizontal: 14, paddingVertical: space.small, alignItems: 'flex-start', gap: space.small },
});
