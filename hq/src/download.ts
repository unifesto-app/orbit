// Opens a PDF the API sends only to a signed-in staff member (a signed paper, a résumé): downloads it with the session's
// token (api.file: renewal and sign-in pinning) to the cache folder, then hands it to the share sheet, where the person
// reads, saves or sends it. A refusal comes back as the API's own { error, message } for the screen to show.
// The legacy download because it answers with the status and leaves the body in the file on a 4xx; the new File API
// throws on those and the API's message is lost.
import type { ApiError } from '@orbit/contract';
import { BROKEN, OFFLINE, type Result } from '@orbit/mobile/api';
import { cacheDirectory, createDownloadResumable, deleteAsync, readAsStringAsync } from 'expo-file-system/legacy';
import { shareAsync } from 'expo-sharing';

import { api } from './session';

const LIMIT_MS = 60_000; // as the client's uploads: a large PDF on a slow connection

/** Downloads `path` (an API path starting with "/") as `name` and opens the share sheet. `name` is the caller's own fixed
 * name ("paper.pdf"), never one from the server, so nothing outside the cache folder can be written. The same name is
 * written over next time, so the cache holds one copy at most, and the system clears it. */
export async function openFile(path: string, name: string): Promise<Result<null>> {
  if (!cacheDirectory || !/^[\w-]+\.pdf$/.test(name)) return { ok: false, status: 0, error: BROKEN };
  const uri = `${cacheDirectory}${name}`;
  const got = await api.file<null>(path, (url, headers) => save(url, headers, uri));
  if (!got.ok) return got;
  try {
    await shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    return got;
  } catch {
    return { ok: false, status: 0, error: BROKEN }; // no share sheet on this phone
  }
}

// Writes the answer to `uri`, as api.file's saver: never throws. A refusal's body is the API's JSON, read back from the
// file, which then goes.
async function save(url: string, headers: Record<string, string>, uri: string): Promise<Result<null>> {
  const task = createDownloadResumable(url, uri, { headers });
  const timer = setTimeout(() => void task.cancelAsync().catch(() => {}), LIMIT_MS);
  try {
    const r = await task.downloadAsync();
    if (!r) return { ok: false, status: 0, error: OFFLINE }; // cancelled at the limit
    if (r.status >= 200 && r.status < 300) return { ok: true, data: null };
    let error: ApiError = BROKEN;
    try {
      const e = JSON.parse(await readAsStringAsync(uri));
      if (typeof e?.error === 'string' && typeof e.message === 'string') error = e;
    } catch {
      // not the API's JSON (a proxy's page): BROKEN
    }
    await deleteAsync(uri, { idempotent: true }).catch(() => {});
    return { ok: false, status: r.status, error };
  } catch {
    await deleteAsync(uri, { idempotent: true }).catch(() => {});
    return { ok: false, status: 0, error: OFFLINE }; // no answer, or cancelled at the limit
  } finally {
    clearTimeout(timer);
  }
}
