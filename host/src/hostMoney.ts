// A host's money from the API (GET /hosts/:id/money; X4), for its Admins in both host apps: Event Partner's Money tab,
// Play Partner's Money tab and the payout and fee plan sheets. Read again each time the screen comes back into view, so
// an ask, an account or a fee plan sent from a sheet shows once it closes.
import type { HostMoney } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { useLoad } from '@orbit/mobile/load';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

import { api } from './session';

/** useLoad, read again each time the screen comes back into view (the first view is the load itself). */
export function useFresh<T>(key: string | null, run: () => Promise<Result<T>>) {
  const m = useLoad<T>(key, run);
  const seen = useRef(false);
  const { reload } = m;
  useFocusEffect(
    useCallback(() => {
      if (seen.current) reload();
      seen.current = true;
    }, [reload]),
  );
  return m;
}

export const useHostMoney = (hostId: string | null | undefined) =>
  useFresh<HostMoney>(hostId ? `money|${hostId}` : null, () => api.authed<HostMoney>('GET', `/hosts/${hostId}/money`));
