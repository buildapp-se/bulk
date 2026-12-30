'use client';
// Tiny persisted store: localStorage + useSyncExternalStore. Server snapshot = defaults, so hydration matches.
import { useSyncExternalStore } from 'react';
import { DEFAULT_PLAN, migratePlan, type Plan } from './calc.ts';
import type { Clock } from './clock.ts';
import { KITS, PROTEINS } from './data.ts';
import { wholeGoods } from './tobuy.ts';

export interface Cook {
  done: Record<string, boolean>;
  clocks: Record<string, Clock>; // step id -> countdown (was `timers`: start times, ignored now)
  bought: Record<string, boolean>; // shopping row key -> ticked
  sub: Record<string, boolean>; // `stepId:row:name` -> ticked row inside a step
  at: number | null; // wall-clock ms of schedule minute 0, set when a timer starts (schedule follows reality from then)
  ready: string | null; // "klart kl" HH:MM; null = start now
  last: number | null; // ms of the latest tick or timer start, to spot a stale session
}
const DEFAULT_COOK: Cook = { done: {}, clocks: {}, bought: {}, sub: {}, at: null, ready: null, last: null };
/** A cooking session's progress, cleared by Nollställ and "Börja om". Rensa allt also clears `bought` and `ready`. */
export const FRESH_COOK = { done: {}, clocks: {}, sub: {}, at: null, last: null } satisfies Partial<Cook>;

function createStore<T extends object>(key: string, initial: T, migrate: (s: T) => T = (s) => s, area = () => localStorage) {
  let state = initial;
  let loaded = false;
  const subs = new Set<() => void>();
  const load = () => {
    if (loaded || typeof window === 'undefined') return;
    loaded = true;
    try {
      const raw = area().getItem(key);
      if (raw) state = migrate({ ...initial, ...(JSON.parse(raw) as Partial<T>) });
    } catch { /* private mode, bad JSON or a plan that no longer resolves: keep defaults */ }
  };
  // Another tab (or the installed PWA) saved: take its state, or the tab that writes last drops the other's changes.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== key && e.key !== null) return; // null = storage cleared
    loaded = false;
    state = initial;
    load();
    subs.forEach((f) => f());
  };
  return {
    get: () => (load(), state),
    set(next: T | ((s: T) => T)) {
      load();
      state = typeof next === 'function' ? (next as (s: T) => T)(state) : next;
      try { area().setItem(key, JSON.stringify(state)); } catch { /* quota/private mode */ }
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      if (!subs.size) window.addEventListener?.('storage', onStorage);
      subs.add(f);
      return () => { subs.delete(f); if (!subs.size) window.removeEventListener?.('storage', onStorage); };
    },
    onStorage,
    initial,
  };
}

// The key's version drops every saved plan: bump it only for a break no migration can bridge. Plan.v is the schema inside it:
// v 1 -> 2 (2026-09-29) re-keys per-box overrides from index to box id, see migratePlan.
export const planStore = createStore<Plan>('bulk:plan:v2', DEFAULT_PLAN, (p) => migratePlan(p as Parameters<typeof migratePlan>[0]));
export const cookStore = createStore<Cook>('bulk:cook:v1', DEFAULT_COOK);
/** Shopping rows (ShopRow.key) already at home. Its own key: it outlives Rensa allt and the next batch.
 *  `chain`: whose prices the list shows, once picked; unknown or missing = the cheapest that has the most. */
export const homeStore = createStore<{ have: Record<string, boolean>; chain?: string }>('bulk:home:v1', { have: {} },
  (s) => ({ ...s, have: s.have && typeof s.have === 'object' ? wholeGoods(s.have) : {} }));

/** Kits marked in Prepp, kit id -> protein id, until they are sent to Välj. This visit only: a reload or a look at another page
 *  dropped them, but last week's marks are of no use. Ids a deploy removed go, byId throws on them. */
export const prepStore = createStore<{ sel: Record<string, string> }>('bulk:prep:v1', { sel: {} }, (s) => ({
  sel: Object.fromEntries(Object.entries(s.sel).filter(([k, p]) => KITS.some((x) => x.id === k) && PROTEINS.some((x) => x.id === p))),
}), () => sessionStorage);

/** Tillagning one step at a time. `step` null = follow the next step to do. This visit only, like the marks above. */
export const walkStore = createStore<{ on: boolean; step: string | null }>('bulk:walk:v1', { on: false, step: null },
  (s) => ({ on: s.on === true, step: typeof s.step === 'string' ? s.step : null }), () => sessionStorage);

export const usePlan = () => useSyncExternalStore(planStore.subscribe, planStore.get, () => planStore.initial);
export const useCook = () => useSyncExternalStore(cookStore.subscribe, cookStore.get, () => cookStore.initial);
export const setPlan = planStore.set;
export const setCook = cookStore.set;
export const useHome = () => useSyncExternalStore(homeStore.subscribe, homeStore.get, () => homeStore.initial);
export const setHome = homeStore.set;
export const useWalk = () => useSyncExternalStore(walkStore.subscribe, walkStore.get, () => walkStore.initial);
export const setWalk = walkStore.set;
export const usePrep = () => useSyncExternalStore(prepStore.subscribe, prepStore.get, () => prepStore.initial);
