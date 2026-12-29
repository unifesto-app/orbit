// How an ended event went, on its page (EVENT32): the share of people who loved it and the reasons they picked, from
// `loved` on GET /events/:id/stats (API35). Totals only, never who. Pure, for node:test.
import { type EventStats, LOVE_TAGS } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

export type Reason = { label: string; count: number; share: number };

/** The section, or null for none: the door still open, under 10 loves, or an API without it. `of` counts accounts, not seats. */
export function lovedView(loved: EventStats['loved']): { share: string; words: string; spoken: string; reasons: Reason[] } | null {
  if (!loved || loved.of <= 0) return null;
  const { people, of, tags } = loved;
  // 100% only when everyone did (199 of 200 rounds up to it), and never 0%.
  const share = `${people >= of ? 100 : Math.min(99, Math.max(1, Math.round((people * 100) / of)))}%`;
  const came = `${whole(people)} of ${whole(of)} ticket holders checked in`;
  return {
    share,
    words: `loved it · ${came}`,
    spoken: `${share} loved it, ${came}`,
    // The sort is stable, so ties stay in LOVE_TAGS order.
    reasons: LOVE_TAGS.map((t) => ({ label: t.label, count: tags[t.id], share: people > 0 ? Math.min(1, tags[t.id] / people) : 0 }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count),
  };
}
