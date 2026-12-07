// Orbit AI's logic (app/(in)/(staff)/ai.tsx), kept off React Native so the tests run it on Node.
import type { AssistantRequest } from '@orbit/contract';

// Counts only, so nothing here asks "who" (owner, 7 Dec 2026: no names or contacts go to the model).
export const STARTERS = ['How did this week go?', 'What’s waiting on me?', 'How many signed up today?', 'Any payments stuck?'];

export const WELCOME = {
  title: 'Hi, I’m Orbit',
  text: 'Ask how Orbit is doing, what’s waiting on you, or where something is in HQ. I only see what your access opens.',
};

export const ASK_MS = 65_000; // the API's model call takes up to 30s and one retry, as the people app's chat

// A bubble on screen. `waiting`: Orbit's, while the answer is out. `aside`: a line from the app (an error), never sent.
export type Message = { id: number; from: 'you' | 'orbit'; text: string; waiting?: boolean; aside?: boolean };

const MAX = { you: 1000, orbit: 8000 } as const;

/** The conversation as the API takes it: what was really said, each cut to its limit, the last 20. */
export function historyOf(messages: Message[]): AssistantRequest['messages'] {
  return messages
    .filter((m) => !m.waiting && !m.aside && m.text.trim())
    // A cut through an emoji leaves half of it, which the API refuses (contract Text): that half goes too.
    .map((m) => ({ from: m.from, text: m.text.slice(0, MAX[m.from]).replace(/[\uD800-\uDBFF]$/, '') }))
    .slice(-20);
}
