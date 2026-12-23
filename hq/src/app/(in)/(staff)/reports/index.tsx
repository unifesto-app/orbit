// Reports (Reports3; Galaxy's /reports, GET /galaxy/reports?status=): Open, Resolved, Dismissed, newest first. Rows and
// words are reports.ts's; a row opens the report.
import { REPORT_STATUSES, REPORT_STATUS_WORDS, type StaffReport, type StaffReportList } from '@orbit/contract';
import { router } from 'expo-router';
import { useState } from 'react';

import { Face, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { openPage, Page } from '../../../../page';
import { reportRow } from '../../../../reports';
import { api } from '../../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Reports() {
  const [open, setOpen] = useState<number>(); // the Open chip's count, once the open list is read
  const chips = REPORT_STATUSES.map((s) => ({ key: s, label: REPORT_STATUS_WORDS[s], count: s === 'open' ? open : undefined }));
  return (
    <Page web="/reports" title="Reports">
      <PagedList<StaffReport>
        title="Reports"
        onBack={back}
        chips={chips}
        read={async ({ chip = 'open' }) => {
          const r = await api.authed<StaffReportList>('GET', `/galaxy/reports?status=${chip}`);
          if (!r.ok) return r;
          if (chip === 'open') setOpen(r.data.reports.length);
          return { ok: true, data: { items: r.data.reports } };
        }}
        row={(q) => {
          const x = reportRow(q, Date.now());
          return <ListRow lead={<Face initials={x.face} shape={x.shape} />} title={x.title} sub={x.sub} side={x.side} onPress={() => openPage(`/reports/${encodeURIComponent(q.id)}`)} />;
        }}
        empty="No reports here."
        failed="Couldn’t load reports."
      />
    </Page>
  );
}
