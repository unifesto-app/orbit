// The widgets on iPhone, made here once: app.json names this file as each one's `initialLayout`, so the build runs it to
// put the first look in the app, for a widget added before HQ is ever opened; and the app runs it at each launch
// (widgets.ts), which is when the phone gets the layouts. Android's are made.android.ts's: a size each, as its layout
// can't tell which size it is.
import { createWidget } from 'expo-widgets';

import { homeLayout, type HomeProps, lockLayout, type LockProps } from './layouts';
import { look } from './look';

export const work = createWidget<HomeProps>('YourWork', homeLayout, { look });
export const needs = [createWidget<HomeProps>('NeedsYou', homeLayout, { look })];
export const lock = createWidget<LockProps>('NeedsYouLock', lockLayout, { look });
export const today = createWidget<HomeProps>('OrbitToday', homeLayout, { look });
