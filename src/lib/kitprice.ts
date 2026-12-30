// What a kit costs per box on Välj, before and after it is picked. Pure, no React.
import { boxTypes, calcBox, type BoxCalc, type Plan, type Targets } from './calc.ts';
import { byId, CARBS, DEFAULT_METHOD, KITS, PROTEINS, VEGS, type Kit, type Protein } from './data.ts';
import { basket, needs, type Offer, type Prices } from './price.ts';

/** kr per box. `low`: something in it has no price anywhere, so the figure is too low. */
export interface PerBox { kr: number; low: boolean }

/** What the complete boxes consume, all bought at one store, per box: the same sum as Ideas. Null = no complete box or no prices. */
export function perBox(calcs: readonly BoxCalc[], P: Prices, offers: readonly Offer[]): PerBox | null {
  const full = calcs.filter((c) => !c.missing.length);
  const b = full.length ? basket(needs(boxTypes(full)), P, offers) : null;
  return b && { kr: b.kr / full.length, low: b.missing.length > 0 };
}

/** The protein a kit gets if picked now: its own pinned one, else the first ticked one it suits, else the first ticked, as in resolveBoxes; nothing ticked = its first. */
export const cardProtein = (k: Kit, p: Plan): Protein =>
  byId(PROTEINS, p.kitProtein[k.id] ?? k.protein.find((id) => p.proteins.some((x) => x.id === id)) ?? p.proteins[0]?.id ?? k.protein[0]);

export interface KitCard { kit: Kit; c: BoxCalc; cost: PerBox | null }
/** Every kit as one box sized to the goal, in KITS order. Never reads `p.kits`: a tap must not re-price or re-sort the list. */
export function kitCards(p: Plan, t: Targets | null, P: Prices, offers: readonly Offer[]): KitCard[] {
  return KITS.map((kit) => {
    const protein = cardProtein(kit, p);
    const method = p.proteins.find((x) => x.id === protein.id)?.method ?? DEFAULT_METHOD(protein);
    const c = calcBox({ i: 0, id: '', kit, protein, method, carb: byId(CARBS, p.kitCarb[kit.id] ?? kit.carb), veg: byId(VEGS, p.kitVeg[kit.id] ?? kit.veg) }, p, t);
    return { kit, c, cost: perBox([c], P, offers) };
  });
}

/** Cheapest first; a price that is too low comes after every full one, no price last. */
export const cheapest = (xs: readonly KitCard[]): KitCard[] => {
  const tier = (x: KitCard) => (!x.cost ? 2 : x.cost.low ? 1 : 0);
  return [...xs].sort((a, b) => tier(a) - tier(b) || (a.cost?.kr ?? 0) - (b.cost?.kr ?? 0));
};
