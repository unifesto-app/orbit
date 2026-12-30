import { type GalaxyKind, KIND_GROUP_WORDS } from "@orbit/contract";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { me } from "../../../api";
import { TabStrip } from "../../tab-strip";
import { PageHeader, ui } from "../../ui";

// Notifications' pages, each its own address, as the PM board's tabs. Kinds and the log open to Platform or People;
// Wording and Broadcasts to Platform only, so their tabs show to them alone.
const TABS = [
  { key: "kinds", label: "Kinds", href: "/notifications" },
  { key: "log", label: "Delivery log", href: "/notifications/log" },
  { key: "wording", label: "Wording", href: "/notifications/wording" },
  { key: "broadcasts", label: "Broadcasts", href: "/notifications/broadcasts" },
] as const;
type Key = (typeof TABS)[number]["key"];

const Tab = ({ t, current }: { t: (typeof TABS)[number]; current: Key }) => (
  <Link href={t.href} prefetch={false} className={ui.tab} aria-current={t.key === current ? "page" : undefined}>
    {t.label}
  </Link>
);
const Strip = ({ current, tabs }: { current: Key; tabs: readonly (typeof TABS)[number][] }) => (
  <TabStrip label="Notifications">
    {tabs.map((t) => (
      <Tab key={t.key} t={t} current={current} />
    ))}
  </TabStrip>
);
async function MyTabs({ current }: { current: Key }) {
  const who = await me();
  return <Strip current={current} tabs={who.ok && who.data.staff?.pages.includes("notifications") ? TABS : TABS.slice(0, 2)} />;
}

// The strip is drawn anew once it's known who is looking, so it finds the open tab when that's one of Platform's.
export const NotificationsTabs = ({ current }: { current: Key }) => (
  <Suspense fallback={<Strip current={current} tabs={TABS.slice(0, 2)} />}>
    <MyTabs current={current} />
  </Suspense>
);

export const NotificationsHeader = ({ current, right }: { current: Key; right?: ReactNode }) => (
  <>
    <PageHeader title="Notifications" right={right} />
    <NotificationsTabs current={current} />
  </>
);

// The catalog's groups, in order, with their titles.
export const GROUPS = Object.entries(KIND_GROUP_WORDS) as [GalaxyKind["group"], string][];
export { CHANNEL_WORDS as CHANNEL_NAMES, kindName } from "@orbit/contract";
