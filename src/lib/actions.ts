'use client';
import { DEFAULT_METHOD, PROTEINS, byId, type MethodId } from './data.ts';
import { pruneOverrides, resolveBoxes, type Goal, type Plan, type Slot } from './calc.ts';
import { planFor } from './ideas.ts';
import type { Pick } from './prep.ts';
import { cookStore, FRESH_COOK, planStore, setCook, setHome, setPlan, setWalk, type Cook } from './store.ts';
import { haptic } from './haptics.ts';

// Structural changes (boxes/kits/proteins) keep per-box edits: overrides are keyed by stable box ids. Only boxes that are gone lose theirs.
const structural = (f: (p: Plan) => Partial<Plan>) => { haptic(); setPlan((p) => { const n = { ...p, ...f(p) }; return { ...n, overrides: pruneOverrides(n) }; }); };

export const MAX_BOXES = 40;
export const setBoxes = (n: number) => structural(() => ({ boxes: Math.min(MAX_BOXES, Math.max(1, n)) }));

export const toggleKit = (id: string) =>
  structural((p) => ({ kits: p.kits.includes(id) ? p.kits.filter((k) => k !== id) : [...p.kits, id] }));

export const toggleProtein = (id: string) =>
  structural((p) => {
    const off = p.proteins.some((x) => x.id === id);
    return {
      proteins: off ? p.proteins.filter((x) => x.id !== id) : [...p.proteins, { id, method: DEFAULT_METHOD(byId(PROTEINS, id)) }],
      // Unticking a protein also unpins it from kits, so no kit keeps a protein you removed.
      kitProtein: off ? Object.fromEntries(Object.entries(p.kitProtein).filter(([, pr]) => pr !== id)) : p.kitProtein,
    };
  });

export const setMethod = (id: string, method: MethodId) => {
  haptic();
  setPlan((p) => ({ ...p, proteins: p.proteins.map((x) => (x.id === id ? { ...x, method } : x)) }));
};

/** Pin a protein to every box of a kit, and tick it in step 2 if it isn't already. */
export const setKitProtein = (kit: string, protein: string) => {
  haptic();
  setPlan((p) => ({
    ...p,
    kitProtein: { ...p.kitProtein, [kit]: protein },
    proteins: p.proteins.some((x) => x.id === protein) ? p.proteins : [...p.proteins, { id: protein, method: DEFAULT_METHOD(byId(PROTEINS, protein)) }],
  }));
};
/**
 * From the prep explorer: add the marked kits to the batch, each pinned to the protein it was marked under.
 * Adds, never replaces: kits and proteins already picked stay, a protein already there keeps its method.
 */
export const sendPrep = (kitProtein: Record<string, string>, proteins: { id: string; method: MethodId }[]) =>
  structural((p) => ({
    kits: [...p.kits, ...Object.keys(kitProtein).filter((k) => !p.kits.includes(k))],
    proteins: [...p.proteins, ...proteins.filter((x) => !p.proteins.some((y) => y.id === x.id))],
    kitProtein: { ...p.kitProtein, ...kitProtein },
  }));
export const setKitVeg = (kit: string, veg: string) => { haptic(); setPlan((p) => ({ ...p, kitVeg: { ...p.kitVeg, [kit]: veg } })); };
// A new batch starts clean: cooking progress and the shopping ticks go too, goal and box count stay.
const freshCook = () => { setCook((c) => ({ ...c, ...FRESH_COOK, bought: {}, ready: null })); setWalk({ on: false, step: null }); };
/** Nollställ and Börja om: the same batch from its first step. */
export const restartCook = () => { haptic(14); setCook((c) => ({ ...c, ...FRESH_COOK })); setWalk((w) => ({ ...w, step: null })); };
/** Empty the batch: kits, proteins, per-kit and per-box choices. Goal, box count and veg mode stay. */
export const clearAll = () => {
  haptic(14);
  setPlan((p) => ({ ...p, kits: [], proteins: [], kitProtein: {}, kitCarb: {}, kitVeg: {}, overrides: {} }));
  freshCook();
};
/** One tap on a ready batch: its plan in place of this one, and a new batch starts clean. Returns what was there, for `restore`. */
export const applyIdea = (picks: readonly Pick[]): { plan: Plan; cook: Cook } => {
  haptic(14);
  const before = { plan: planStore.get(), cook: cookStore.get() };
  setPlan((p) => planFor(p, picks));
  freshCook();
  return before;
};
export const restore = (before: { plan: Plan; cook: Cook }) => { haptic(); setPlan(before.plan); setCook(before.cook); };
/** Har hemma, on Välj and on Ingredienser: every key the good can have on a list (`Good.keys`), so it leaves the list whatever unit it is in. */
export const setHaveGood = (keys: readonly string[], on: boolean) => { haptic(); setHome((s) => ({ ...s, have: { ...s.have, ...Object.fromEntries(keys.map((k) => [k, on])) } })); };
export const setKitCarb = (kit: string, carb: string) => { haptic(); setPlan((p) => ({ ...p, kitCarb: { ...p.kitCarb, [kit]: carb } })); };
export const setRegion = (region: Plan['region']) => { haptic(); setPlan((p) => ({ ...p, region })); };
export const setVegMode =(vegMode: Plan['vegMode']) => { haptic(); setPlan((p) => ({ ...p, vegMode })); };
export const setGoal = (g: Partial<Goal>) => setPlan((p) => ({ ...p, goal: { ...p.goal, ...g } }));

export const setSlot = (box: string, slot: Slot, id: string | null) => {
  haptic();
  setPlan((p) => ({ ...p, overrides: { ...p.overrides, [box]: { ...p.overrides[box], [slot]: id } } }));
};

export const resetBox = (box: string) => {
  haptic();
  setPlan((p) => { const o = { ...p.overrides }; delete o[box]; return { ...p, overrides: o }; });
};

/** Swap the full contents of two boxes, by position. */
export const swapBoxes = (a: number, b: number) => {
  if (a === b) return;
  haptic(14);
  setPlan((p) => {
    const boxes = resolveBoxes(p);
    // An empty slot moves as "cleared" (null), but not one that is empty only because nothing is picked yet: that would
    // keep the box empty after the pick. Carb and veg follow the kit unless they were cleared.
    const slots = (i: number) => Object.fromEntries((['protein', 'kit', 'carb', 'veg'] as const).map((s) => [s, boxes[i][s]?.id ?? null] as const)
      .filter(([s, id]) => id !== null || p.overrides[boxes[i].id]?.[s] === null || (s === 'protein' && p.proteins.length > 0) || (s === 'kit' && p.kits.length > 0)));
    return { ...p, overrides: { ...p.overrides, [boxes[a].id]: slots(b), [boxes[b].id]: slots(a) } };
  });
};
