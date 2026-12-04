"use client";

import { DOC_BODY_MAX, DOC_TITLE_MAX, type DocAudience } from "@orbit/contract";
import { type ReactNode, startTransition, useActionState } from "react";
import { ui } from "../../ui";
import type { Done } from "../actions";
import act from "../act.module.css";
import { askToSign, createDocument, publishDraft, saveDraft } from "./actions";
import styles from "./documents.module.css";

// A form sent by hand (onSubmit), so a refused save keeps everything typed; the API's message shows under it.
function Form({ action, label, children }: { action: (prev: Done, f: FormData) => Promise<Done>; label: string; children: ReactNode }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form
      className={`${act.form} ${styles.wide}`}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        startTransition(() => submit(f));
      }}
    >
      {children}
      {state.error && (
        <p role="alert" className={act.alert}>
          {state.error}
        </p>
      )}
      <div>
        <button className={`${ui.btn} ${ui.primary}`} disabled={pending}>
          {label}
        </button>
      </div>
    </form>
  );
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className={act.label}>
    {label}
    {children}
  </label>
);

const AUDIENCE_NAMES: Record<DocAudience, string> = { staff: "Staff, to sign", host: "A host's owner, for the host" };

// The title and text, as one draft. Monospaced, as the signed copy is.
const Text = ({ title, body }: { title?: string; body?: string }) => (
  <>
    <Field label="Title">
      <input name="title" className={`${ui.input} ${styles.field}`} required maxLength={DOC_TITLE_MAX} defaultValue={title} />
    </Field>
    <Field label="Text">
      <textarea name="body" className={`${ui.input} ${styles.text}`} required maxLength={DOC_BODY_MAX} defaultValue={body} />
    </Field>
  </>
);

export function NewDocument({ audiences }: { audiences: DocAudience[] }) {
  return (
    <Form action={createDocument} label="Save draft">
      <Field label="Short name">
        <input name="slug" className={ui.input} required maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="host-agreement" />
      </Field>
      <p className={ui.secondary}>Lowercase letters, digits and hyphens. It never changes.</p>
      <Field label="Signed by">
        <select name="audience" className={ui.input}>
          {audiences.map((a) => (
            <option key={a} value={a}>
              {AUDIENCE_NAMES[a]}
            </option>
          ))}
        </select>
      </Field>
      <Text />
    </Form>
  );
}

export function Editor({ slug, title, body }: { slug: string; title: string; body: string }) {
  return (
    <Form action={saveDraft} label="Save draft">
      <input type="hidden" name="slug" value={slug} />
      <Text title={title} body={body} />
    </Form>
  );
}

export function Publish({ slug, first }: { slug: string; first: boolean }) {
  return (
    <Form action={publishDraft} label="Publish">
      <input type="hidden" name="slug" value={slug} />
      {first ? (
        <input type="hidden" name="resign" value="no" />
      ) : (
        <fieldset className={styles.choices}>
          <legend className={act.label}>Who signs again</legend>
          <label>
            <input type="radio" name="resign" value="yes" required /> Everyone: earlier signatures stop counting
          </label>
          <label>
            <input type="radio" name="resign" value="no" required /> Nobody: a wording fix, earlier signatures stay current
          </label>
        </fieldset>
      )}
      <p className={ui.secondary}>Logged. A published version never changes; the next save starts a new one.</p>
    </Form>
  );
}

export function Ask({ documentId, host }: { documentId: string; host: boolean }) {
  return (
    <Form action={askToSign} label="Ask to sign">
      <input type="hidden" name="documentId" value={documentId} />
      <Field label="Their user id">
        <input name="userId" className={ui.input} required placeholder="From their page in Users" />
      </Field>
      {host && (
        <Field label="Host id">
          <input name="hostId" className={ui.input} required placeholder="From the host's page" />
        </Field>
      )}
      <Field label="Name on the paper (optional)">
        <input name="name" className={ui.input} maxLength={120} placeholder="The name on their account" />
      </Field>
      <Field label="Role (optional)">
        <input name="role" className={ui.input} maxLength={120} placeholder="Fills {{role}}" />
      </Field>
      {host && (
        <Field label="Host's name on the paper (optional)">
          <input name="host" className={ui.input} maxLength={120} placeholder="The host's name, or one in Latin letters" />
        </Field>
      )}
      <p className={ui.secondary}>Logged. They find it in My papers.</p>
    </Form>
  );
}
