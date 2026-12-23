// Fees (Fees3, FeesChange3; Galaxy's /money/fees): each host's plan and where its buyer fee sits, found by host name on
// Return. GET /galaxy/money/fees?q=&page=. A row opens Change plan: the contract's plans with their rates, the buyer fee
// in the price or on top, and a reason (PUT …/fees/:hostId {plan, feeIncluded, reason}, as Galaxy). Rules: accounts.ts.
import type { ApiError, FeePlan, HostFees } from '@orbit/contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { type Fees, feesPath, feesRow, feesWrite, planMeaning, PLANS, planTag, withSet } from '../../../../accounts';
import { SwitchLine, Tick } from '../../../../edit';
import { Face, Group, Line, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { Page } from '../../../../page';
import { api } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';

type Host = HostFees['hosts'][number];
const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function FeesScreen() {
  const [set, setSet] = useState<Record<string, Fees>>({}); // plans changed here since the list was read
  const [picked, setPicked] = useState<Host | null>(null);
  const save = async (h: Host, f: Fees, reason: string): Promise<ApiError | null> => {
    const w = feesWrite(h.id, f, reason);
    if (!w) return { error: 'notFound', message: 'There’s nothing here.' };
    const r = await api.authed(w.method, w.path, w.body);
    if (!r.ok) return r.error;
    setSet((m) => ({ ...m, [h.id]: f }));
    return null;
  };
  return (
    <Page web="/money/fees" title="Fees">
      <PagedList<Host>
        title="Fees"
        onBack={back}
        search="Host name"
        min={1}
        read={async ({ page, q }) => {
          const r = await api.authed<HostFees>('GET', feesPath(q, page));
          if (r.ok && page === 1) setSet({}); // a fresh list is the truth
          return r.ok ? { ok: true, data: { items: r.data.hosts, total: r.data.total, page: r.data.page, pageSize: r.data.pageSize } } : r;
        }}
        row={(raw) => {
          const h = withSet(raw, set);
          const x = feesRow(h);
          return <ListRow lead={<Face initials={x.face} shape="host" />} title={x.title} sub={x.sub} tag={x.tag} onPress={() => setPicked(h)} />;
        }}
        empty="No hosts here."
        failed="Couldn’t load fees."
      />
      {picked && <ChangePlan key={picked.id} host={picked} onClose={() => setPicked(null)} save={save} />}
    </Page>
  );
}

/** FeesChange3: the plans ticked one of, the buyer fee switch, a reason, Change plan. */
function ChangePlan({ host, onClose, save }: { host: Host; onClose: () => void; save: (h: Host, f: Fees, reason: string) => Promise<ApiError | null> }) {
  const [plan, setPlan] = useState<FeePlan>(host.plan);
  const [feeIncluded, setIncluded] = useState(host.feeIncluded);
  return (
    <ReasonSheet open onClose={onClose} title={host.name} placeholder="Reason" confirm="Change plan" onConfirm={(reason) => save(host, { plan, feeIncluded }, reason)}>
      <Group style={s.flush}>
        {PLANS.map((p) => (
          <Line key={p} label={planTag(p)} sub={planMeaning(p, feeIncluded)} lead={<Tick on={p === plan} />} checked={p === plan} chevron={false} onPress={() => setPlan(p)} />
        ))}
        <SwitchLine label="Buyer fee in the price" value={feeIncluded} onValueChange={setIncluded} />
      </Group>
    </ReasonSheet>
  );
}

const s = StyleSheet.create({
  flush: { marginHorizontal: 0 },
});
