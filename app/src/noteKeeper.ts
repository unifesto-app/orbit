// The one note there is at a time: how long it stays, and that its button works once (APP55 S24). Pure, so noteKeeper.test.ts
// runs it on Node; notes.ts has the app's own.

/** `small`: a second line. `main`: its button is the bright one, where there's room for that. */
export type Note = { text: string; small?: string; action?: { label: string; run: () => void; main?: boolean } };
export type Shown = Note & { id: number };

const TO_TAP = 10_000;
const TO_READ = 4_000;

/** `say`: tells a screen reader. */
export function noteKeeper(say: (words: string) => void) {
  let shown: Shown | null = null;
  let last = 0;
  let stays = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const put = (next: Shown | null) => {
    shown = next;
    for (const l of listeners) l();
  };
  const hide = () => {
    clearTimeout(timer);
    if (shown) put(null);
  };
  const wait = () => {
    clearTimeout(timer);
    if (shown && !stays) timer = setTimeout(hide, shown.action ? TO_TAP : TO_READ);
  };
  return {
    now: () => shown,
    /** Told when the note changes, and only then. */
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    /** In place of the one that's up, if any. */
    show(note: Note) {
      put({ ...note, id: ++last });
      say([note.text, note.small, note.action?.label].filter(Boolean).join('. '));
      wait();
    },
    hide,
    /** Its button, which does nothing once the note is on its way out: a second tap doesn't undo twice. */
    tapped(note: Shown) {
      if (shown?.id !== note.id) return;
      hide();
      note.action?.run();
    },
    /** With a screen reader on, a note stays till it's closed, one that's up already too. */
    stay(on: boolean) {
      stays = on;
      wait();
    },
  };
}
