// Team invites waiting for this account (GET /me/invites) and accepting one (POST /invites/:id/accept), then the
// account read again so a started role shows in its teams. Welcome lists them; Event Partner's Host tab too, for an
// Admin invited to another host.
import { useLoad } from '@orbit/mobile/load';
import { useRef, useState } from 'react';

import { api, refreshMe, useSession } from '../session';

export type Invite = { id: string; hostId: string; hostName: string; role: 'admin' | 'crew'; accepted: boolean };

export function useInvites() {
  const me = useSession()?.me;
  const invites = useLoad<Invite[]>(me ? `invites|${me.id}` : null, () => api.authed<Invite[]>('GET', '/me/invites'));
  const [busy, setBusy] = useState<string | null>(null);
  const working = useRef(false); // the same as `busy`, read at once: a double tap accepts once
  const [error, setError] = useState<string | null>(null);
  // True once the API took it. `taken` runs then, while the account is read again (which opens a started seat).
  async function accept(i: Invite, taken?: () => void) {
    if (working.current) return false;
    working.current = true;
    setBusy(i.id);
    setError(null);
    const r = await api.authed('POST', `/invites/${i.id}/accept`);
    working.current = false;
    setBusy(null);
    if (!r.ok) {
      setError(r.error.message);
      return false;
    }
    taken?.();
    invites.reload();
    await refreshMe();
    return true;
  }
  return { invites, busy, error, accept };
}
