// The widgets on iPhone, made here once: app.json names this file as each one's `initialLayout`, so the build runs it to
// put the first look in the app, for a widget added before Orbit is ever opened; and the app runs it at each launch
// (widgets.ts), which is when the phone gets the layouts. Android's are made.android.ts's: a size each, as its layout
// can't tell which size it is.
import { createLiveActivity, createWidget } from 'expo-widgets';

import { lockLayout, type LockProps, type TicketProps, ticketLayout, type WeekProps, weekLayout } from './layouts';
import { liveLayout } from './live';
import { look } from './look';
import type { LiveCard } from './plan';

export const tickets = [createWidget<TicketProps>('NextTicket', ticketLayout, { look })];
export const lock = createWidget<LockProps>('NextTicketLock', lockLayout, { look });
export const week = createWidget<WeekProps>('NearWeek', weekLayout, { look });
export const live = createLiveActivity<LiveCard>('Plan', liveLayout);
