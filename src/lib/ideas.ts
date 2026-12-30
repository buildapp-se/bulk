// Ready batches for Välj: two kits, two proteins, scored on the goal and the week's prices. Pure, no React.
// Every figure comes from calc.ts and price.ts on planFor's plan, so a card shows exactly what the plan becomes.
import { boxTypes, calcBox, offGoal, resolveBoxes, schedule, shopping, targets, type BoxCalc, type Plan } from './calc.ts';
import { byId, KITS, PROTEINS } from './data.ts';
import { cost, protPrep, type Pick } from './prep.ts';
import { atHome, goodId } from './tobuy.ts';
import { basket, listPrices, needs, type Chain, type Offer, type Prices } from './price.ts';

export const ANGLES = ['billig', 'snabb', 'kort'] as const;
export type Angle = (typeof ANGLES)[number];
/** kr: what one box consumes. list: the whole shopping list in whole packs at `chain`, the figure Ingredienser opens on. */
/** rows: goods left to buy, without what is at home. */
export interface Idea { id: string; picks: Pick[]; kr: number; chain: Chain; list: number; min: number; rows: number }
export type Ideas = Record<Angle, Idea[]>;

/** The plan with these picks instead of its own kits: goal, boxes, region and veg mode stay, per-kit and per-box choices go. */
export const planFor = (plan: Plan, picks: readonly Pick[]): Plan => ({
  ...plan,
  kits: picks.map((x) => x.kit.id),
  proteins: [...new Set(picks.map((x) => x.protein))].map((p) => ({ id: p.id, method: protPrep(p).m })),
  kitProtein: Object.fromEntries(picks.map((x) => [x.kit.id, x.protein.id])),
  kitCarb: {}, kitVeg: {}, overrides: {},
});

const idOf = (picks: readonly Pick[]) => picks.map((x) => `${x.kit.id}:${x.protein.id}`).join('+');

/** gap: ingredients no chain has a price for, so `kr` is too low. */
type Scored = Idea & { warn: number; gap: number; knife: number };
const RANK: Record<Angle, (x: Scored) => number[]> = {
  billig: (x) => [x.warn, x.gap, x.kr],
  snabb: (x) => [x.warn, x.min, x.knife, x.kr],
  kort: (x) => [x.warn, x.rows, x.kr],
};
const ranked = (xs: readonly Scored[], a: Angle) => xs.map((x) => ({ x, r: RANK[a](x) }))
  .sort((p, q) => p.r.map((v, i) => v - q.r[i]).find((d) => d !== 0) ?? (p.x.id < q.x.id ? -1 : 1)).map(({ x }) => x);

/**
 * Best first per angle. Only the `short` best single kits of each angle are paired: every pair took seconds on a phone.
 * `chain`: whose list price to show, once picked on Ingredienser; it doesn't change the order.
 * Filips kits are left out until they are taste tested. A box that misses the goal rules its pair out.
 */
export function ideas(plan: Plan, P: Prices, offers: readonly Offer[], have: Readonly<Record<string, boolean>> = {}, chain?: string, short = 12): Ideas {
  const t = targets(plan.goal);
  const home = atHome(have);
  // A box depends on kit × protein, not on its place in the batch.
  const boxes = new Map<string, BoxCalc>();
  const score = (picks: Pick[]): Scored | null => {
    const p = planFor(plan, picks);
    const calcs = resolveBoxes(p).map((b) => {
      const k = `${b.kit!.id}:${b.protein!.id}`;
      const c = boxes.get(k) ?? calcBox(b, p, t);
      boxes.set(k, c);
      return c;
    });
    if (calcs.some((c) => c.missing.length || offGoal(c, t))) return null;
    const b = basket(needs(boxTypes(calcs)), P, offers);
    if (!b) return null;
    const s = schedule(calcs, p), rows = shopping(calcs);
    const at = (c?: string) => listPrices(rows, { ...P, stores: P.stores.filter((x) => x.chain === c) }, offers, have).at(0);
    const list = at(chain) ?? at(b.store.chain)!;
    return { id: idOf(picks), picks, kr: b.kr / calcs.length, chain: list.store.chain, list: list.kr, min: s.total, rows: home.size ? rows.filter((r) => !home.has(goodId(r))).length : rows.length, warn: s.warnings.length, gap: b.missing.length, knife: cost(picks).knife };
  };
  const none: Ideas = { billig: [], snabb: [], kort: [] };
  if (plan.boxes < 2) return none; // two kits don't fit in one box
  const singles = KITS.filter((k) => !k.id.startsWith('filips-'))
    .flatMap((kit) => kit.protein.map((id) => score([{ kit, protein: byId(PROTEINS, id) }]))).filter((x) => x !== null);
  const pairs = new Map<string, Scored | null>(); // the angles share many pairs
  const best = (a: Angle): Idea[] => {
    // Id order, so a pair reads the same whichever angle asks for it.
    const top = ranked(singles, a).slice(0, short).map((x) => x.picks[0]).sort((x, y) => (idOf([x]) < idOf([y]) ? -1 : 1));
    const mine = top.flatMap((x, i) => top.slice(i + 1).filter((y) => y.kit !== x.kit && y.protein !== x.protein).map((y) => {
      const k = idOf([x, y]);
      if (!pairs.has(k)) pairs.set(k, score([x, y]));
      return pairs.get(k)!;
    })).filter((x) => x !== null);
    return ranked(mine, a);
  };
  return { billig: best('billig'), snabb: best('snabb'), kort: best('kort') };
}

const shares = (a: Idea, b: Idea) => a.picks.some((x) => b.picks.some((y) => y.kit === x.kit));

/** The three cards, best first, no kit twice. An angle with nothing left has no card. */
export function firstCards(all: Ideas): Partial<Record<Angle, Idea>> {
  const cards: Partial<Record<Angle, Idea>> = {};
  for (const a of ANGLES) cards[a] = all[a].find((x) => !Object.values(cards).some((y) => y && shares(x, y)));
  return cards;
}

/** Byt: the next in rank that shares no kit with the other cards and isn't in `seen`. Null = every one was shown, start over. */
export const nextIdea = (list: readonly Idea[], others: readonly Idea[], seen: ReadonlySet<string>): Idea | null =>
  list.find((x) => !seen.has(x.id) && !others.some((y) => shares(x, y))) ?? null;
