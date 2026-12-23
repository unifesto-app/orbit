// Payments (Payments3; Galaxy's /money/payments): every Razorpay order, newest first, by status, or found by a Razorpay
// order or payment id. GET /galaxy/money/payments?status=&q=&page=. Rows and words are money.ts's; a row opens the payment.
import type { PaymentList, PaymentRow } from '@orbit/contract';
import { router } from 'expo-router';

import { Face, ListRow } from '../../../../../lines';
import { PagedList } from '../../../../../list';
import { PAYMENT_CHIPS, paymentRow, paymentsPath } from '../../../../../money';
import { openPage, Page } from '../../../../../page';
import { api } from '../../../../../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Payments() {
  return (
    <Page web="/money/payments" title="Payments">
      <PagedList<PaymentRow>
        title="Payments"
        onBack={back}
        search="Razorpay order or payment id"
        chips={PAYMENT_CHIPS}
        read={async ({ page, chip, q }) => {
          const r = await api.authed<PaymentList>('GET', paymentsPath(chip, q, page));
          return r.ok ? { ok: true, data: { items: r.data.payments, total: r.data.total, page: r.data.page, pageSize: r.data.pageSize } } : r;
        }}
        row={(p) => {
          const x = paymentRow(p);
          return (
            <ListRow
              lead={<Face initials={x.face} />}
              title={x.title}
              sub={x.sub}
              figure={{ value: x.amount }}
              tag={x.tag}
              onPress={() => openPage(`/money/payments/${encodeURIComponent(p.id)}`)}
            />
          );
        }}
        empty="No payments here."
        failed="Couldn’t load payments."
      />
    </Page>
  );
}
