// The app's tabs, Home and Search, in the shared glass tab bar (@orbit/mobile/tabs, where its history lives) with the
// chat orb beside it and the orb's bubble, its line from orbNudge, gone once the chat has been used (src/chatUsed.ts).
import { GlassTabs, TAB_ICONS } from '@orbit/mobile/tabs';
import { router } from 'expo-router';

import { useChatUsed } from '../../chatUsed';
import { orbNudge } from '../../tabBar';
import { useLayout } from '../../useLayout';

const TABS = [
  { name: 'index', href: '/', label: 'Home', ...TAB_ICONS.home },
  { name: 'search', href: '/search', label: 'Search', ...TAB_ICONS.search },
] as const;

const openChat = () => router.push('/chat');
const nudge = (tab: string) => orbNudge(tab, new Date(), Math.random());

export default function TabsLayout() {
  const used = useChatUsed();
  const { layout } = useLayout(); // the rail and the centred capsule on tablets
  return <GlassTabs tabs={TABS} layout={layout} orb={{ onPress: openChat, nudge, nudgeOff: used }} />;
}
