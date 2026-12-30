import { type Href, router } from 'expo-router';

import { tabMove } from './links';

/** Goes to a tab already there, closing what's over it. `path`: where they are now. */
export const toTab = (href: Href, path: string) => router[tabMove(typeof href === 'string' ? href : href.pathname, path)](href);
