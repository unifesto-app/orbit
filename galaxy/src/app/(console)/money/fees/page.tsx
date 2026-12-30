import type { FeePlan, HostFees } from "@orbit/contract";
import type { Metadata } from "next";
import Form from "next/form";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Icon } from "../../../icons";
import { LiveSearch } from "../../../live-search";
import { Alert, Container, ListTable, LoadingSections, Pages, ui } from "../../../ui";
import { Act } from "../../act";
import { PageLink } from "../../page-link";
import { setFees } from "../actions";
import { LoadingOpenNumbers, OpenNumbers } from "../open-numbers";
import { first, MoneyHeader } from "../tabs";

// Money › Fees (API: GET /galaxy/money/fees, PUT …/:hostId): each host's plan, 3% buyer + 2% host or 5% buyer + 0%
// host (owner, 25 Nov 2026), and whether the buyer fee sits inside the price, under how many hosts are on each (every
// host, whatever is searched). A change is for sales from then on.
export const metadata: Metadata = { title: "Fees" };

const PLANS: Record<FeePlan, string> = { "3+2": "3% buyer, 2% host", "5+0": "5% buyer, 0% host" };

export default function Fees({ searchParams }: PageProps<"/money/fees">) {
  return (
    <div className={ui.page}>
      <MoneyHeader
        current="fees"
        right={
          <Suspense fallback={null}>
            <Search searchParams={searchParams} />
          </Suspense>
        }
      />
      <Suspense
        fallback={
          <>
            <LoadingOpenNumbers n={2} />
            <LoadingSections sections={[4]} />
          </>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Props = Pick<PageProps<"/money/fees">, "searchParams">;

const typed = async ({ searchParams }: Props) => first((await searchParams).q)?.trim() ?? "";

async function Search(props: Props) {
  return (
    <Form action="/money/fees" replace scroll={false} role="search" className={ui.search}>
      <Icon name="search" />
      <LiveSearch className={ui.input} name="q" defaultValue={await typed(props)} placeholder="Host name" aria-label="Host name" />
    </Form>
  );
}

async function Body(props: Props) {
  const q = await typed(props);
  const page = first((await props.searchParams).page) ?? "1";
  const r = await read<HostFees>(`/galaxy/money/fees?q=${encodeURIComponent(q)}&page=${encodeURIComponent(page)}`);
  if (!r.ok)
    return (
      <div className={ui.listing}>
        <Alert>{r.error.message}</Alert>
      </div>
    );
  const { plans } = r.data;
  return (
    <>
      {plans && (
        <OpenNumbers
          items={(Object.keys(PLANS) as FeePlan[]).map((k) => ({ value: plans[k].toLocaleString("en-IN"), label: PLANS[k], line: "Hosts on this plan" }))}
        />
      )}
      <Container title="Hosts" count={r.data.total}>
        {r.data.hosts.length === 0 ? (
          <p className={ui.secondary}>No hosts here.</p>
        ) : (
          <ListTable label="Hosts">
            <thead>
              <tr>
                <th>Host</th>
                <th>Plan</th>
                <th>Buyer fee</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.data.hosts.map((h) => (
                <tr key={h.id}>
                  <td>
                    <PageLink page="hosts" href={`/hosts/${h.id}`}>
                      {h.name}
                    </PageLink>
                  </td>
                  {/* The same words, the percentages in Inverter; the select's options below stay plain text. */}
                  <td>{PLANS[h.plan].split(/(\d+%)/).map((s, i) => (i % 2 ? <span key={i} className="num">{s}</span> : s))}</td>
                  <td>{h.feeIncluded ? "In the price" : "On top"}</td>
                  <td>
                    <Act label="Change" title={`Change ${h.name}’s fees`} action={setFees} hidden={{ id: h.id }} who="The host's admins are told the new plan">
                      <label>
                        Plan
                        {/* Keyed: React never moves a select's default after the first draw, so after a save it would offer the old plan. */}
                        <select key={h.plan} className={ui.input} name="plan" defaultValue={h.plan}>
                          {Object.entries(PLANS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className={ui.row}>
                        <input type="checkbox" name="feeIncluded" defaultChecked={h.feeIncluded} /> Buyer fee inside the price
                      </label>
                    </Act>
                  </td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
        <Pages path={`/money/fees${q ? `?q=${encodeURIComponent(q)}` : ""}`} {...r.data} />
      </Container>
    </>
  );
}
