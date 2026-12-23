// A report (Report3; Galaxy's /reports/[id], GET /galaxy/reports/:id): the report, what it's about, then Dismiss or
// Resolve while it's open, each with an optional note staff see and the reporter doesn't (POST …/resolve | dismiss
// {note}). The fix is on the subject's own page: its line opens it (openPage). Lines are reports.ts's.
import type { ApiError, StaffReportDetail } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, styles as ui } from '@orbit/mobile/parts';
import { color, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionBar, BAR_SPACE, Button, Group, Line, Tag, Tags } from '../../../../lines';
import { openPage, Page } from '../../../../page';
import { isUuid, type ReportLine, reportView } from '../../../../reports';
import { api, useSession } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
type Act = 'resolve' | 'dismiss';

export default function ReportScreen() {
  return (
    <Page web="/reports/[id]" title="Report">
      <Report />
    </Page>
  );
}

function Report() {
  const insets = useSafeAreaInsets();
  const staff = useSession()?.me.staff ?? null;
  const { id } = useLocalSearchParams<{ id: string }>();
  const [act, setAct] = useState<Act | null>(null);
  const [pulled, setPulled] = useState(false); // a pull, until its answer lands
  const report = useLoad<StaffReportDetail>(isUuid(id) ? `report|${id}` : null, () =>
    api.authed<StaffReportDetail>('GET', `/galaxy/reports/${id}`).then((r) => {
      setPulled(false);
      return r;
    }),
  );
  if (!isUuid(id)) return <Gone />;
  const q = report.data;
  const pull = () => {
    setPulled(true);
    report.reload();
  };
  const decide = async (a: Act, note: string): Promise<ApiError | null> => {
    const r = await api.authed('POST', `/galaxy/reports/${id}/${a}`, { note: note || undefined });
    if (!r.ok) return r.error;
    report.reload(); // not logged: the page shows the decision as the API holds it
    return null;
  };
  const v = q && reportView(q, staff, Date.now());
  const line = (l: ReportLine) => <Line key={l.key} label={l.label} value={l.value} onPress={l.href ? () => openPage(l.href!) : undefined} />;

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + BAR_SPACE }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
      >
        <Header title={v?.title ?? 'Report'} onBack={back} />
        {!v ? (
          report.error && !pulled ? <Failed text="Couldn’t load this report." error={report.error} onRetry={report.reload} /> : <Loading />
        ) : (
          <>
            {report.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
            <Tags>
              {v.tags.map((t) => (
                <Tag key={t.text} {...t} />
              ))}
            </Tags>
            <Group title="Report">{v.report.map(line)}</Group>
            <Group title="About">{v.about.map(line)}</Group>
          </>
        )}
      </ScrollView>
      {v?.open && (
        <ActionBar>
          <Button label="Dismiss" dark onPress={() => setAct('dismiss')} />
          <Button label="Resolve" onPress={() => setAct('resolve')} />
        </ActionBar>
      )}
      {(['dismiss', 'resolve'] as const).map((a) => (
        <ReasonSheet
          key={`${id}|${a}`}
          open={act === a}
          onClose={() => setAct(null)}
          title={a === 'resolve' ? 'Resolve report' : 'Dismiss report'}
          placeholder="Note · staff see it, the reporter doesn’t"
          confirm={a === 'resolve' ? 'Resolve' : 'Dismiss'}
          optional
          onConfirm={(note) => decide(a, note)}
        />
      ))}
    </View>
  );
}

function Gone() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
      <Header title="Report" onBack={back} />
      <Empty text="That report isn’t here." />
    </View>
  );
}
