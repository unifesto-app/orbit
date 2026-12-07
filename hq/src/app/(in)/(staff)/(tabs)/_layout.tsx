// Home and Search in the apps' glass tab bar (@orbit/mobile/tabs), with the chat orb beside it opening Orbit AI (ai.tsx).
import { GlassTabs, TAB_ICONS } from '@orbit/mobile/tabs';
import { router } from 'expo-router';

const TABS = [
  { name: 'index', href: '/', label: 'Home', ...TAB_ICONS.home },
  { name: 'search', href: '/search', label: 'Search', ...TAB_ICONS.search },
] as const;

// navigate, not push: a quick second tap doesn't stack a second chat.
const ORB = { onPress: () => router.navigate('/ai') };

export default function Tabs() {
  return <GlassTabs tabs={TABS} orb={ORB} />;
}
