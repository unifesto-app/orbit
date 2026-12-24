// Analytics (Analytics3; Galaxy's /analytics, GET /galaxy/analytics): who uses Orbit, how often, on what, and whether they
// come back. Each read writes an audit row, so it's read on open and on a pull only. Revenue shows only to holders of
// Money (the API sends null to the rest). The board's rows are readonly.ts's.
import type { AnalyticsStats } from '@orbit/contract';

import { Board, ReadPage } from '../../../board';
import { Page } from '../../../page';
import { analyticsPage } from '../../../readonly';

export default function Analytics() {
  return (
    <Page web="/analytics" title="Analytics">
      <ReadPage<AnalyticsStats> title="Analytics" path="/galaxy/analytics" failed="Couldn’t load analytics.">
        {(d) => <Board page={analyticsPage(d)} />}
      </ReadPage>
    </Page>
  );
}
