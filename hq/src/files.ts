// download.ts with the phone's own parts. The legacy file system because its download answers with the status and
// leaves a 4xx's body in the file; the new File API throws on those and the API's message is lost. Foreground only: the
// legacy default hands the request, bearer token and all, to iOS's background daemon, which can still send it after the
// app is killed or the person signs out.
import {
  cacheDirectory,
  createDownloadResumable,
  deleteAsync,
  FileSystemSessionType,
  makeDirectoryAsync,
  moveAsync,
  readAsStringAsync,
} from 'expo-file-system/legacy';
import { shareAsync } from 'expo-sharing';

import { makeOpenFile } from './download';
import { isShut } from './lock';
import { api } from './session';

export const openFile = makeOpenFile({
  cache: cacheDirectory,
  download(url, uri, headers) {
    const task = createDownloadResumable(url, uri, { headers, sessionType: FileSystemSessionType.FOREGROUND });
    return { run: () => task.downloadAsync(), cancel: () => task.cancelAsync() };
  },
  read: (uri) => readAsStringAsync(uri),
  remove: (uri) => deleteAsync(uri, { idempotent: true }),
  mkdir: (uri) => makeDirectoryAsync(uri, { intermediates: true }),
  move: (from, to) => moveAsync({ from, to }),
  // A download that lands after a relock doesn't put the share sheet over the lock: tap again once unlocked.
  share: async (uri) => {
    if (!isShut()) await shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  },
  file: api.file,
  now: Date.now,
});
