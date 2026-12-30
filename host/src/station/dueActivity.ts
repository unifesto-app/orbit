// The next booking due, as Play Partner's Live Activity on iPhone: from its check-in opening till they're in and the next
// one is due, or it ends (dueNow in widgetPlan.ts).
import { liveActivity } from '../liveActivity';
import { isStation } from '../variant';
import type { DueNow } from './widgetPlan';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- @expo/ui throws on a build without it: read only where it's used
export const dueActivity = liveActivity<DueNow>('Due', isStation, () => (require('./dueLayout') as typeof import('./dueLayout')).dueLayout);
