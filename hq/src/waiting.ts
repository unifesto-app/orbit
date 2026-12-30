// "Needs you": each count in the dashboard's `waiting` with its words and its Galaxy list (galaxy/src/app/(console)/),
// for Home and the widgets (widgetPlan.ts). `brief`: the widgets' shorter words, where Home's don't fit.
import type { DashboardStats } from '@orbit/contract';

export const WAITING: { key: keyof NonNullable<DashboardStats['waiting']>; one: string; many?: string; brief?: [one: string, many: string]; href: string }[] = [
  { key: 'requests', one: 'event request', brief: ['host request', 'host requests'], href: '/requests' },
  { key: 'verifyRequests', one: 'host to verify', many: 'hosts to verify', href: '/requests?kind=verify' },
  { key: 'ownerRequests', one: 'change of owner to answer', many: 'changes of owner to answer', brief: ['owner change', 'owner changes'], href: '/requests?kind=owner' },
  { key: 'support', one: 'support thread', href: '/support' },
  { key: 'reports', one: 'report', href: '/reports' },
  { key: 'refundAsks', one: 'refund ask to answer', many: 'refund asks to answer', brief: ['refund ask', 'refund asks'], href: '/money/refunds' },
  { key: 'refunds', one: 'failed refund', href: '/money/refunds' },
  { key: 'payouts', one: 'payout', href: '/money/payouts' },
  { key: 'payoutAccounts', one: 'payout account to check', many: 'payout accounts to check', brief: ['payout account', 'payout accounts'], href: '/money/payout-accounts' },
  { key: 'tickets', one: 'ticket for you', many: 'tickets for you', href: '/tickets' },
  // Papers staff asked others to sign, still out; not the viewer's own (those are Account's My papers).
  { key: 'papers', one: 'paper out for signing', many: 'papers out for signing', brief: ['paper out', 'papers out'], href: '/documents' },
];
