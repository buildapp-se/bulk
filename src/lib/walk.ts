// "Laga steg för steg": which step to show and when it is due. Pure: no React, no DOM, so scripts/check.ts runs it.
import type { Step } from './calc.ts';
import { leftMs, type Clock } from './clock.ts';

type Marks = { done: Record<string, boolean>; clocks: Record<string, Clock> };

/** The first step that is neither ticked nor started. */
export const nextStep = (steps: Step[], { done, clocks }: Marks) => steps.find((s) => !done[s.id] && !clocks[s.id]);
/** What there is to do after step `id`. */
export const stepAfter = (steps: Step[], m: Marks, id: string) => nextStep(steps.filter((s) => s.id !== id), m);
/** The step on screen: the one asked for, else the next to start, else the running clock that ends first. Undefined = all done. */
export const shownStep = (steps: Step[], m: Marks, id: string | null, now: number) =>
  steps.find((s) => s.id === id) ?? nextStep(steps, m)
  ?? steps.filter((s) => !m.done[s.id]).sort((a, b) => leftMs(m.clocks[a.id], now) - leftMs(m.clocks[b.id], now))[0];
/** Ms until a step is due, 0 = now. Until a timer or "klart kl" fixes the schedule it moves with the clock and never counts down. */
export const dueIn = (at: number, now: number, fixed: boolean) => (fixed && at - now > 30000 ? at - now : 0);
