// The helpers every section file uses, kept out of model.ts: model.ts imports each section for BUILT, so a section
// reaching back into it for these was a require cycle (Metro warned on every load). Types only from model.ts.
import type { DayCount } from '@orbit/contract';

import type { Block, Fact } from './model.ts';

/** The graph's days: the last 14. */
export const last14 = (days: DayCount[]) => days.slice(-14);

/** Whether a series has days to draw: a graph with none is left out. */
export const drawn = (days?: DayCount[]): days is DayCount[] => !!days?.length;

/** A facts block, or nothing when none of its facts are in the answer. */
export const factsBlock = (heading: string, facts: (Fact | false | undefined)[]): Block[] => {
  const shown = facts.filter((f): f is Fact => !!f);
  return shown.length ? [{ kind: 'facts', heading, facts: shown }] : [];
};
