// The widgets on Android; what this file is, made.ts says. `lock` is the short one here: the same few words.
import { createWidget } from 'expo-widgets';

import { type HomeProps, type LockProps, shortLayout, smallLayout, wideLayout } from './layouts.android';
import { look } from './look';

export const work = createWidget<HomeProps>('YourWork', smallLayout, { look });
export const needs = [createWidget<HomeProps>('NeedsYou', smallLayout, { look }), createWidget<HomeProps>('NeedsYouWide', wideLayout, { look })];
export const lock = createWidget<LockProps>('NeedsYouShort', shortLayout, { look });
export const today = createWidget<HomeProps>('OrbitToday', wideLayout, { look });
