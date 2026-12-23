// Opening a PDF the API sends only to a signed-in staff member (a signed paper, a résumé): download it with the
// session's token (api.file: renewal and sign-in pinning) into the cache's downloads folder, then hand it to the share
// sheet, where the person reads, saves or sends it. A refusal comes back as the API's own { error, message } for the
// screen to show. The phone's parts (file system, share sheet, api.file) come in as `deps`, so node:test runs this
// (download.test.ts); files.ts wires the real ones.
import { BROKEN, OFFLINE, type Result } from '@orbit/mobile/api';

export const DOWNLOADS = 'downloads/'; // under the cache folder; sign-out deletes it whole
const LIMIT_MS = 60_000; // as the client's uploads: a large PDF on a slow connection

/** A download under way: `run` answers the status (undefined once cancelled) or throws; `cancel` stops it. */
export type Task = { run(): Promise<{ status: number } | undefined>; cancel(): Promise<void> };
export type Deps = {
  cache: string | null; // the cache folder's URI, ending in "/"
  download(url: string, uri: string, headers: Record<string, string>): Task;
  read(uri: string): Promise<string>;
  remove(uri: string): Promise<void>; // no error when it isn't there
  mkdir(uri: string): Promise<void>; // no error when it's there
  move(from: string, to: string): Promise<void>;
  share(uri: string): Promise<void>;
  file<T>(path: string, save: (url: string, headers: Record<string, string>) => Promise<Result<T>>): Promise<Result<T>>;
  now(): number;
  limitMs?: number;
};

export function makeOpenFile(d: Deps) {
  const drop = (uri: string) => d.remove(uri).catch(() => {});

  // Writes the answer to `part`, as api.file's saver: never throws. A refusal's body is the API's JSON, read back from
  // the part, which openFile then deletes with every other outcome but a kept 2xx.
  async function save(url: string, headers: Record<string, string>, part: string): Promise<Result<null>> {
    const task = d.download(url, part, headers);
    const timer = setTimeout(() => void task.cancel().catch(() => {}), d.limitMs ?? LIMIT_MS);
    try {
      const r = await task.run();
      if (!r) return { ok: false, status: 0, error: OFFLINE }; // cancelled at the limit
      if (r.status >= 200 && r.status < 300) return { ok: true, data: null };
      let error = BROKEN;
      try {
        const e = JSON.parse(await d.read(part));
        if (typeof e?.error === 'string' && typeof e.message === 'string') error = e;
      } catch {
        // not the API's JSON (a proxy's page): BROKEN
      }
      return { ok: false, status: r.status, error };
    } catch {
      return { ok: false, status: 0, error: OFFLINE }; // no answer, or cancelled at the limit
    } finally {
      clearTimeout(timer);
    }
  }

  // Downloads `path` (an API path starting with "/") and opens the share sheet on it as `name`, the caller's own fixed
  // name ("paper.pdf"), never one from the server. Only an answer kept after api.file (a 2xx still for this sign-in)
  // becomes `name`. Never throws.
  async function one(path: string, name: string): Promise<Result<null>> {
    if (!d.cache || !/^[\w-]+\.pdf$/.test(name)) return { ok: false, status: 0, error: BROKEN };
    const dir = `${d.cache}${DOWNLOADS}`;
    const part = `${dir}${name}.${d.now()}.part`;
    const done = `${dir}${name}`;
    try {
      await d.mkdir(dir);
      // A refusal, a time-out (Android leaves what came) and a sign-out while it came (api.file then answers signedOut,
      // even over a 200) all leave a part behind: it goes.
      const got = await d.file<null>(path, (url, headers) => save(url, headers, part));
      if (!got.ok) {
        await drop(part);
        return got;
      }
      await drop(done);
      await d.move(part, done);
    } catch {
      await drop(part);
      return { ok: false, status: 0, error: BROKEN };
    }
    try {
      // Not deleted after: the app it went to may still be reading it. The cache keeps one copy per name until sign-out.
      await d.share(done);
      return { ok: true, data: null };
    } catch {
      return { ok: false, status: 0, error: BROKEN }; // no share sheet on this phone
    }
  }

  // One at a time: a second download of the same name (another résumé opened while the first was slow) would replace the
  // file the first one's share sheet is still showing.
  let last: Promise<unknown> = Promise.resolve();
  return function openFile(path: string, name: string): Promise<Result<null>> {
    const next = last.then(() => one(path, name));
    last = next;
    return next;
  };
}
