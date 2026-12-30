import { HOST_KINDS, HOST_STATUS_WORDS, type Me, type StaffVerifyRequest } from "@orbit/contract";
import type { ReactNode } from "react";
import { linkOf } from "../../../../link";
import { verifyActs } from "../../../../requests";
import { Container, Facts, PageHeader, Pairs, phone, ui } from "../../../ui";
import { Act, Actions } from "../../act";
import { declineRequest, verifyHost } from "../../actions";
import { PageLink } from "../../page-link";
import styles from "../requests.module.css";
import { time, VerifyBadge } from "../status";

// A host asking to be verified (EVENT23, Take 29). Verify is the host page's own (POST /galaxy/hosts/:id/verify), which
// answers this ask with it, so only holders of Hosts see it; Decline is the queue's, and its reason goes to the host's
// Admins. The API refuses staff on the host's team, and staff their own ask, the platform owner aside.
export function VerifyAsk({ q, viewer }: { q: StaffVerifyRequest; viewer: Me | null }) {
  const h = q.host;
  const acts = verifyActs(viewer, q);
  const sender = q.user.name ?? (q.user.phone ? phone(q.user.phone) : q.user.email) ?? "No name yet";

  return (
    <div className={ui.page}>
      <PageHeader title={h.name} back="/requests?kind=verify" description={<>Asked <span className="num">{time(q.createdAt)}</span></>} />

      <Facts
        facts={[
          ["Status", <VerifyBadge key="s" status={q.status} />],
          ["Kind", HOST_KINDS[h.kind] ?? h.kind],
          ["City", h.city],
        ]}
      />

      {acts.length > 0 && (
        <Actions>
          {/* The name staff checked goes with it: a rename since then refuses it, as does this ask answered or withdrawn. */}
          {acts.includes("verify") && <Act label="Verify" action={verifyHost} hidden={{ id: h.id, name: h.name, askId: q.id }} who="Staff see this; the host doesn’t" />}
          <Act label="Decline" action={declineRequest} hidden={{ id: q.id }} who="The host’s Admins see this" />
        </Actions>
      )}

      {q.decidedAt && (
        <Container side title="Answer">
          <Pairs pairs={[...(q.note ? [["Reason given", q.note, true] as [string, ReactNode, boolean]] : []), ["Answered", time(q.decidedAt)]]} />
        </Container>
      )}

      <Container side title="Is it theirs?">
        <Pairs
          pairs={[
            ["Their link", q.link && <TheirLink key="l" link={q.link} />, true],
            ["Must be on that page", `heyorbit.in/h/${h.slug}`],
          ]}
        />
        {linkOf(q.link) && <p className={ui.secondary}>Check the address bar once it opens.</p>}
      </Container>

      <Container side title="Host">
        <Pairs
          pairs={[
            [q.askedName === h.name ? "Name" : `Asked as ${q.askedName}`, <PageLink key="h" page="hosts" href={`/hosts/${h.id}`}>{h.name}</PageLink>],
            ["Status", `${HOST_STATUS_WORDS[h.status]}, ${h.visibility} page`],
            ["Followers", h.followers.toLocaleString("en-IN")],
            ["Sent by", <PageLink key="u" page="users" href={`/users/${q.user.id}`}>{sender}</PageLink>],
            ...(h.logo ? [] : [["Logo", "Missing"] as [string, ReactNode]]),
            ["About", h.about, true],
          ]}
        />
      </Container>
    </div>
  );
}

// Typed by the host: the site in full, the whole address under it when there's more, and a link only when it's https. A
// plain <a>, so nothing is fetched before the press, and the page it opens learns nothing of HQ.
function TheirLink({ link }: { link: string }) {
  const l = linkOf(link);
  if (!l) return <span className={styles.host}>{link}</span>;
  return (
    <>
      <a className={styles.host} href={l.href} target="_blank" rel="noopener noreferrer nofollow">
        {l.site}
      </a>
      {l.more && <span className={styles.address}>{l.more}</span>}
    </>
  );
}
