// Failed webhooks (Webhooks3; Galaxy's /money/failed-webhooks, GET /galaxy/money/failed-webhooks, not logged): the last
// 200 calls to /razorpay/webhook refused, newest first: why, what it said, when. Rows are readonly.ts's.
import type { FailedWebhook } from '@orbit/contract';
import { Figures, layout } from '@orbit/mobile/parts';
import { color, font } from '@orbit/mobile/theme';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { ReadPage } from '../../../../board';
import { Page } from '../../../../page';
import { webhookRow } from '../../../../readonly';
import { Empty } from '../../../../states';

export default function FailedWebhooks() {
  return (
    <Page web="/money/failed-webhooks" title="Failed webhooks">
      <ReadPage<FailedWebhook[]> title="Failed webhooks" path="/galaxy/money/failed-webhooks" failed="Couldn’t load failed webhooks.">
        {(d) =>
          d.length === 0 ? (
            <Empty text="None refused." />
          ) : (
            <View style={s.list}>
              {d.map((w) => {
                const r = webhookRow(w);
                return (
                  <View key={w.id} style={s.it} accessible>
                    <View style={s.tx}>
                      <Text style={s.t}>{r.title}</Text>
                      <Text style={s.mono} numberOfLines={4}>
                        {r.excerpt}
                      </Text>
                    </View>
                    <Text style={s.side}>
                      <Figures>{r.side}</Figures>
                    </Text>
                  </View>
                );
              })}
            </View>
          )
        }
      </ReadPage>
    </Page>
  );
}

const s = StyleSheet.create({
  list: { marginTop: layout.block, marginHorizontal: layout.side, gap: 20 },
  it: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  tx: { flex: 1, minWidth: 0, gap: 4 },
  t: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12, lineHeight: 17, color: color.secondary },
  side: { flexShrink: 0, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
});
