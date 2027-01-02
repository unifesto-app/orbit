// landing.ts, on the app's own place. Kept outside the screen, as an answer may come after the page has gone.
import { useSyncExternalStore } from 'react';

import { placeNow, setPlace } from '../place';
import { landing } from './landing';

const home = landing({ chosen: placeNow, choose: setPlace });
export const { landed, notLanded, forget: forgetMissed } = home;
export const useMissed = () => useSyncExternalStore(home.subscribe, home.missed);
