// Latest questions (AppContent3's last Ask Orbit line; no board of its own, Galaxy's AskPanel tables in the list and
// sheet pattern, plan Q6): cost per India day for 30 days, then the latest 50 asks, a tap opening one in full. Shows
// what the App content page read of GET /galaxy/ask (audit-logged); opened on its own, it reads once.
import type { AskAdmin } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { Header, layout, styles as ui } from '@orbit/mobile/parts';
import { space } from '@orbit/mobile/theme';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ASK_PATH, askDetail, askNow, askRow, dayLabel, dollars } from '../../../../content';
import { flush } from '../../../../contentEditor';
import { back, SheetBody } from '../../../../eventEditors';
import { Group, Line, ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api } from '../../../../session';
import { Sheet, SheetLine } from '../../../../sheet';
import { Empty, Failed, Loading } from '../../../../states';

export default function QuestionsScreen() {
  return (
    <Page web="/app-content" title="Latest questions">
      <Questions />
    </Page>
  );
}

function Questions() {
  const insets = useSafeAreaInsets();
  const [had] = useState(askNow);
  const load = useLoad<AskAdmin>(had ? null : 'app-content|questions', () => api.authed<AskAdmin>('GET', ASK_PATH));
  const [open, setOpen] = useState<number | null>(null);
  const a = had ?? load.data;
  const item = open === null ? null : a?.log[open];
  const d = item && askDetail(item);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={ui.page} contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}>
        <Header title="Latest questions" onBack={back} />
        {!a ? (
          load.error ? (
            <Failed text="Couldn’t load Ask Orbit." error={load.error} onRetry={load.reload} />
          ) : (
            <Loading />
          )
        ) : (
          <>
            {a.log.length === 0 ? (
              <Empty text="Nobody has asked yet." />
            ) : (
              <View style={{ marginTop: layout.block, marginHorizontal: layout.side, gap: 20 }}>
                {a.log.map((e, i) => {
                  const r = askRow(e);
                  return <ListRow key={i} title={r.title} sub={r.sub} tag={r.tag} onPress={() => setOpen(i)} />;
                })}
              </View>
            )}
            {a.days.length === 0 ? (
              <Group title="Cost per day">
                <Line label="No questions in the last 30 days." />
              </Group>
            ) : (
              <Group title="Cost per day">
                {a.days.map((day) => (
                  <Line key={day.day} label={dayLabel(day.day)} sub={`${day.asks} ${day.asks === 1 ? 'question' : 'questions'}`} value={dollars(day.costUsd)} figure />
                ))}
              </Group>
            )}
          </>
        )}
      </ScrollView>
      {item && d && (
        <Sheet open onClose={() => setOpen(null)} title="Question" shrink>
          <SheetBody>
            <SheetLine>{item.question}</SheetLine>
            <SheetLine>{d.reply}</SheetLine>
            <Group style={flush}>
              {d.lines.map(([k, v]) => (
                <Line key={k} label={k} value={v} />
              ))}
            </Group>
          </SheetBody>
        </Sheet>
      )}
    </View>
  );
}
