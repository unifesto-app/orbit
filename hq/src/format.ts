// Numbers as Orbit HQ shows them. Pure, so node:test runs it (format.test.ts).

export type Change = { text: string; dir: 'up' | 'down' | 'flat' };

const CAP = 999; // past +999% the number says nothing more

/** This week against last week: "+12%", "−4%" (a real minus sign) or "0%". Null when there is no last week to compare. */
export function changeOf(now: number, last?: number | null): Change | null {
  if (!last) return null;
  const pct = Math.min(Math.round(((now - last) / last) * 100), CAP);
  if (pct > 0) return { text: `+${pct}%`, dir: 'up' };
  if (pct < 0) return { text: `−${-pct}%`, dir: 'down' };
  return { text: '0%', dir: 'flat' }; // also a rounded -0
}
