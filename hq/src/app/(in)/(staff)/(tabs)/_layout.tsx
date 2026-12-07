// Home and Search in the apps' glass tab bar (@orbit/mobile/tabs), with no chat orb: Orbit AI comes much later.
import { GlassTabs, TAB_ICONS } from '@orbit/mobile/tabs';

const TABS = [
  { name: 'index', href: '/', label: 'Home', ...TAB_ICONS.home },
  { name: 'search', href: '/search', label: 'Search', ...TAB_ICONS.search },
] as const;

export default function Tabs() {
  return <GlassTabs tabs={TABS} />;
}
