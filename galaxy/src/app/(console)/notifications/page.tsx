import { CHANNELS, type Channel, type GalaxyKinds, type KillSwitch } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { me, read } from "../../../api";
import { Alert, Badge, Container, ListTable, LoadingSections, ui } from "../../ui";
import { Act } from "../act";
import { time } from "../requests/status";
import { setSwitch } from "./actions";
import { CHANNEL_NAMES, GROUPS, kindName, NotificationsHeader } from "./tabs";

// Notifications › Kinds (notifications build plan, PR 7; API: GET /galaxy/notifications/kinds, PUT …/switches): every
// kind in the catalog by group, and Galaxy's kill switch per channel. Holders of Platform switch; People only read.
// Must kinds have no switch of their own; the whole-channel switch stops them too. Every button says Switch off, so an
// open form says what it switches.
export const metadata: Metadata = { title: "Notifications" };

const LEVELS = { must: "Must", normal: "Normal", low: "Low" } as const;

export default function Kinds() {
  return (
    <div className={ui.page}>
      <NotificationsHeader current="kinds" />
      <Suspense fallback={<LoadingSections sections={[CHANNELS.length, ...GROUPS.map(() => CHANNELS.length + 2)]} />}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const [r, who] = await Promise.all([read<GalaxyKinds>("/galaxy/notifications/kinds"), me()]);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const can = who.ok && !!who.data.staff?.pages.includes("notifications");
  return (
    <>
      <Container title="Whole channel">
        <p className={ui.secondary}>Stops every kind on that channel, Must kinds too, but never HQ staff emails. For when a provider is broken.</p>
        {/* Three switches, not a list: they fit a phone, where a list's table would scroll them out of view. */}
        <table className={ui.table} aria-label="Whole channel">
          <thead>
            <tr>
              {CHANNELS.map((ch) => (
                <th key={ch}>{CHANNEL_NAMES[ch]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {CHANNELS.map((ch) => (
                <td key={ch}>
                  <Switch kind="*" channel={ch} off={r.data.all[ch]} can={can} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </Container>
      {GROUPS.map(([group, title]) => {
        const kinds = r.data.kinds.filter((k) => k.group === group);
        return (
          <Container key={group} title={title} count={kinds.length}>
            <ListTable label={title}>
              <thead>
                <tr>
                  <th>Kind</th>
                  <th>Level</th>
                  {CHANNELS.map((ch) => (
                    <th key={ch}>{CHANNEL_NAMES[ch]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {kinds.map((k) => (
                  <tr key={k.kind}>
                    <td>{kindName(k.kind)}</td>
                    <td>{LEVELS[k.level]}</td>
                    {CHANNELS.map((ch) => (
                      <td key={ch}>
                        {!k.channels.includes(ch) ? (
                          <span className={ui.secondary}>–</span>
                        ) : r.data.all[ch] && !(ch === "email" && k.group === "staff") ? (
                          // The whole channel is off (staff emails always try: api/src/notifications.ts, stops).
                          <Badge tone="error">Off (whole channel)</Badge>
                        ) : k.level === "must" ? (
                          <span className={ui.secondary}>Always on</span>
                        ) : (
                          <Switch kind={k.kind} channel={ch} off={k.off[ch]} can={can} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </ListTable>
          </Container>
        );
      })}
    </>
  );
}

// One switch: its state, who switched it off and why, and for Platform the button that flips it with a reason.
function Switch({ kind, channel, off, can }: { kind: string; channel: Channel; off?: KillSwitch; can: boolean }) {
  return (
    <div className={ui.row}>
      {off ? <Badge tone="error">Off</Badge> : <Badge tone="success">On</Badge>}
      {off && (
        <span className={ui.secondary} title={off.reason}>
          {off.by ?? "Staff"}, <span className="num">{time(off.at)}</span>
        </span>
      )}
      {can && (
        <Act
          label={off ? "Switch on" : "Switch off"}
          action={setSwitch}
          hidden={{ kind, channel, off: off ? "false" : "true" }}
          who="Everyone with Platform sees this"
          title={`Switch ${off ? "on" : "off"} ${kind === "*" ? `the whole ${CHANNEL_NAMES[channel]} channel` : `${CHANNEL_NAMES[channel]} for ${kindName(kind)}`}`}
        />
      )}
    </div>
  );
}
