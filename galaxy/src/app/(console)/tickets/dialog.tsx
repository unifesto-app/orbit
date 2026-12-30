"use client";

import { type PmBoard, PM_PRIORITIES, PM_STATUSES, type PmPriority, type PmStatus, type PmTask, type PmTaskRow, type PmTrack } from "@orbit/contract";
import { useEffect, useRef, useState } from "react";
import { sendKeeping } from "../../live-search";
import { Alert, ui } from "../../ui";
import { addNote, readTask, saveTask } from "./actions";
import { PRIORITY_NAMES, STATUS_NAMES } from "./board";
import styles from "./pm.module.css";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

// The next free key in a track: "P" with P1 to P13 taken gives "P14".
const nextKey = (track: string, tasks: PmTaskRow[]) => {
  const n = tasks.filter((t) => t.track === track).map((t) => Number(/(\d+)$/.exec(t.key)?.[1] ?? 0));
  return `${track}${Math.max(0, ...n) + 1}`;
};

// One task to read and edit, or a new one (taskKey null). It reads the task fresh on opening and saves with when it
// read it, so a save never lands over a change made since (often Claude's); the API answers that with a message.
export function TaskDialog({
  taskKey,
  tracks,
  retired,
  tasks,
  staff,
  teams,
  defaultTrack,
  onClose,
}: {
  taskKey: string | null;
  tracks: PmTrack[];
  retired: string[]; // tracks with every task closed: offered only for a task already on one
  tasks: PmTaskRow[];
  staff: PmBoard["staff"];
  teams: PmBoard["teams"];
  defaultTrack: string;
  onClose: () => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const noteForm = useRef<HTMLFormElement>(null);
  const [task, setTask] = useState<PmTask | null>(null);
  const [error, setError] = useState<string>();
  const [ready, setReady] = useState(!taskKey);

  useEffect(() => box.current?.showModal(), []);
  useEffect(() => {
    if (!taskKey) return;
    let live = true;
    readTask(taskKey).then((r) => {
      if (!live) return;
      setTask(r.task ?? null);
      setError(r.error);
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, [taskKey]);

  const close = () => box.current?.close(); // the dialog's close event calls onClose

  const save = async (f: FormData) => {
    const key = task?.key ?? String(f.get("key") ?? "").trim();
    if (!task && tasks.some((t) => t.key.toLowerCase() === key.toLowerCase())) return setError(`${key} already exists. Pick another key.`);
    const text = (k: string) => String(f.get(k) ?? "");
    const r = await saveTask({
      key,
      track: text("track"),
      title: text("title").trim(),
      status: text("status") as PmStatus,
      owner: text("owner").trim(),
      priority: text("priority") as PmPriority,
      assigneeId: text("assigneeId"),
      roleId: text("roleId"),
      dueDate: text("dueDate"),
      labels: text("labels").split(",").map((l) => l.trim()).filter(Boolean),
      notes: text("notes"),
      ...(task ? { ifUpdatedAt: task.updatedAt } : {}),
    });
    if (r.error) setError(r.error);
    else close();
  };

  const note = async (f: FormData) => {
    if (!task) return;
    const r = await addNote(task.key, String(f.get("message") ?? "").trim());
    if (r.error) return setError(r.error);
    setError(undefined);
    noteForm.current?.reset(); // before the re-read: if that fails, the note isn't there to be sent twice
    const again = await readTask(task.key);
    // The fields still show the task as first read, so a save is still checked against that time.
    if (again.task) setTask({ ...again.task, updatedAt: task.updatedAt });
  };

  return (
    <dialog ref={box} className={styles.dialog} onClose={onClose} aria-labelledby="pm-dialog-title">
      <h2 id="pm-dialog-title" className={styles.dialogTitle}>
        {task ? `${task.key} · ${task.title}` : taskKey ? taskKey : "New task"}
      </h2>
      <Alert>{error}</Alert>
      {!ready ? (
        <p className={ui.secondary}>Loading…</p>
      ) : taskKey && !task ? null : (
        <form action={save} onSubmit={(e) => sendKeeping(save)(e)} className={styles.form}>
          <div className={styles.grid}>
            <label className={styles.field}>
              Key
              <input className={ui.input} name="key" defaultValue={task?.key ?? nextKey(defaultTrack, tasks)} readOnly={!!task} required maxLength={32} />
            </label>
            <label className={styles.field}>
              Track
              <select className={ui.input} name="track" defaultValue={task?.track ?? defaultTrack} required>
                {tracks.filter((t) => !retired.includes(t.key) || t.key === task?.track).map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.key} · {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Status
              <select className={ui.input} name="status" defaultValue={task?.status ?? "PLANNED"}>
                {PM_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_NAMES[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Priority
              <select className={ui.input} name="priority" defaultValue={task?.priority ?? "normal"}>
                {PM_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_NAMES[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Assignee
              <select className={ui.input} name="assigneeId" defaultValue={task?.assignee?.id ?? ""}>
                <option value="">Nobody</option>
                {/* One no longer on the staff stays pickable here, so saving doesn't drop them. */}
                {[...staff, ...(task?.assignee && !staff.some((s) => s.id === task.assignee!.id) ? [task.assignee] : [])].map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name ?? "Unnamed"}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Team
              <select className={ui.input} name="roleId" defaultValue={task?.team?.id ?? ""}>
                <option value="">None</option>
                {[...teams, ...(task?.team && !teams.some((r) => r.id === task.team!.id) ? [task.team] : [])].map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Owner
              <input className={ui.input} name="owner" defaultValue={task?.owner ?? ""} maxLength={80} />
            </label>
            <label className={styles.field}>
              Due
              <input className={ui.input} type="date" name="dueDate" defaultValue={task?.dueDate ?? ""} />
            </label>
            <label className={styles.field}>
              Labels <span className={ui.secondary}>(commas between)</span>
              <input className={ui.input} name="labels" defaultValue={task?.labels.join(", ") ?? ""} />
            </label>
          </div>
          <label className={styles.field}>
            Title
            <input className={ui.input} name="title" defaultValue={task?.title ?? ""} required maxLength={500} />
          </label>
          <label className={styles.field}>
            Notes
            <textarea className={`${ui.input} ${styles.notes}`} name="notes" defaultValue={task?.notes ?? ""} maxLength={20000} rows={8} />
          </label>
          <div className={ui.row}>
            <button className={`${ui.btn} ${ui.primary}`}>{task ? "Save" : "Create task"}</button>
            <button type="button" className={ui.btnLink} onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {task && (
        <section className={styles.history}>
          <h3 className={styles.historyTitle}>Activity</h3>
          <form ref={noteForm} action={note} onSubmit={(e) => sendKeeping(note)(e)} className={ui.row}>
            <input className={ui.input} name="message" placeholder="Add a note" aria-label="Add a note" required maxLength={2000} />
            <button className={ui.btn}>Add</button>
          </form>
          <ul className={styles.log}>
            {task.activity.map((a) => (
              <li key={a.id}>
                <span className={styles.message}>{a.message}</span>
                <span className={styles.by}>
                  <span className="num">{when(a.at)}</span> · {a.actor}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </dialog>
  );
}
