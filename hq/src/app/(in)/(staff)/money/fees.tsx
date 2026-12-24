// Fees (Fees3, FeesChange3; Galaxy's /money/fees): each host's plan and where its buyer fee sits, found by host name on
// Return. GET /galaxy/money/fees?q=&page=. A row opens Change plan: the contract's plans with their rates, the buyer fee
// in the price or on top, and a reason (PUT …/fees/:hostId {plan, feeIncluded, reason}, as Galaxy). Rules: accounts.ts.
import type { ApiError, FeePlan, HostFees } from '@orbit/contract';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { type Fees, feesPath, feesRow, type FeesSet, feesWrite, planChanged, planMeaning, PLANS, planTag, setFromRead, withSet } from '../../../../accounts';
import { SwitchLine, Tick } from '../../../../edit';
import { Face, Group, Line, ListRow } from '../../../../lines';
import { PagedList } from '../../../../list';
import { Page } from '../../../../page';
import { api, refreshMe } from '../../../../session';
import { ReasonSheet } from '../../../../sheet';

type Host = HostFees['hosts'][number] & { readAt: number }; // readAt: the read's stamp on the screen's counter
const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function FeesScreen() {
  const tick = useRef(0); // one counter stamps reads as they begin and saves as they land
  const [set, setSet] = useState<Record<string, FeesSet>>({}); // plans changed here; rows read later are the truth
  const [picked, setPicked] = useState<Host | null>(null); // the row as read
  const save = async (id: string, f: Fees, reason: string): Promise<ApiError | null> => {
    const w = feesWrite(id, f, reason);
    if (!w) return { error: 'notFound', message: 'There’s nothing here.' };
    const r = await api.authed(w.method, w.path, w.body);
    if (!r.ok) {
      if (r.status === 404) void refreshMe(); // access ended shows No access; a host gone reads the same
      return r.error;
    }
    const at = ++tick.current; // stamped as the PUT answers, never inside an updater React may run late or twice
    setSet((m) => ({ ...m, [id]: { at, to: f } }));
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
          const at = ++tick.current;
          const r = await api.authed<HostFees>('GET', feesPath(q, page));
          if (r.ok) setSet((m) => setFromRead(m, r.data.hosts, at)); // a newer read's values outrank my older saves
          return r.ok ? { ok: true, data: { items: r.data.hosts.map((h) => ({ ...h, readAt: at })), total: r.data.total, page: r.data.page, pageSize: r.data.pageSize } } : r;
        }}
        row={(raw) => {
          const x = feesRow(withSet(raw, set));
          return <ListRow lead={<Face initials={x.face} shape="host" />} title={x.title} sub={x.sub} tag={x.tag} onPress={() => setPicked(raw)} />;
        }}
        onFail={(st) => st === 404 && void refreshMe()} // access ended: No access shows
        empty="No hosts here."
        failed="Couldn’t load fees."
      />
      {picked && <ChangePlan key={picked.id} host={withSet(picked, set)} onClose={() => setPicked(null)} save={save} />}
    </Page>
  );
}

/** FeesChange3: the plans ticked one of, the buyer fee switch, a reason, Change plan. `host` is the row as shown. */
function ChangePlan({ host, onClose, save }: { host: Host; onClose: () => void; save: (id: string, f: Fees, reason: string) => Promise<ApiError | null> }) {
  const [plan, setPlan] = useState<FeePlan>(host.plan);
  const [feeIncluded, setIncluded] = useState(host.feeIncluded);
  return (
    <ReasonSheet
      open
      onClose={onClose}
      title={host.name}
      placeholder="Reason"
      confirm="Change plan"
      ready={planChanged(host, { plan, feeIncluded })}
      onConfirm={(reason) => save(host.id, { plan, feeIncluded }, reason)}
    >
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
