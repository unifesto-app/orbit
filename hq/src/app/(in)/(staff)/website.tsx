// Website (Website3; Galaxy's /website, GET /galaxy/website/stats): heyorbit.in from its own visit log, the last 30 days.
// Each read writes an audit row, so it's read on open and on a pull only. Times are medians and the page speeds the 75th
// percentile, never averages. The board's rows are readonly.ts's.
import type { SiteStats } from '@orbit/contract';

import { Board, ReadPage } from '../../../board';
import { Page } from '../../../page';
import { websitePage } from '../../../readonly';
import { Empty } from '../../../states';

export default function Website() {
  return (
    <Page web="/website" title="Website">
      <ReadPage<SiteStats> title="Website" path="/galaxy/website/stats" failed="Couldn’t load the website’s numbers.">
        {(d) => {
          const page = websitePage(d);
          return page ? <Board page={page} /> : <Empty text="No visits logged yet." />;
        }}
      </ReadPage>
    </Page>
  );
}
