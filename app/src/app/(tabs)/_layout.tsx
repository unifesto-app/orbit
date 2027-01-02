// The app's tabs, Home and Search, in its own bar (src/look/TabBar.tsx) with the orb beside it, which opens the chat. The
// orb's line comes from orbNudge, and never again once the chat has been used (src/chatUsed.ts).
import { router } from 'expo-router';

import { useChatUsed } from '../../chatUsed';
import { type Tab, TabBar } from '../../look/TabBar';
import { orbNudge } from '../../tabBar';

const TABS: readonly Tab[] = [
  { name: 'index', href: '/', label: 'Home', icon: 'home' },
  { name: 'search', href: '/search', label: 'Search', icon: 'search' },
];

const openChat = () => router.push('/chat');
const line = (tab: string, most: number) => orbNudge(tab, new Date(), Math.random(), most);

export default function TabsLayout() {
  return <TabBar tabs={TABS} orb={{ onPress: openChat, line, quiet: useChatUsed() }} />;
}
