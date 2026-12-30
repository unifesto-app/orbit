// The Door's Live Activity, on iPhone in Event Partner: from an event's first count here till its check-in closes.
import { liveActivity } from '../liveActivity';
import { isLaunch } from '../variant';
import type { DoorNow } from './widgetPlan';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- @expo/ui throws on a build without it: read only where it's used
export const doorActivity = liveActivity<DoorNow>('Door', isLaunch, () => (require('./doorLayout') as typeof import('./doorLayout')).doorLayout);
