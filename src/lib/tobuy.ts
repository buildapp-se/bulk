// What a kit adds to the shopping: its goods beyond what the batch needs and what is at home. Pure, no React.
import { calcBox, DEFAULT_PLAN, shopping, type Box, type BoxCalc, type ShopRow } from './calc.ts';
import { byId, CARBS, DEFAULT_METHOD, INGR, KITS, PROTEINS, VEGS, type IngrId, type Kit } from './data.ts';
import { cheapest, type KitCard } from './kitprice.ts';
import { kind } from './prep.ts';

/** What is ticked at home, by ShopRow.key, as homeStore keeps it. */
type Have = Readonly<Record<string, boolean>>;

/** One good whatever unit the row is in: "citron|" and "citron|st" are the same lemon. Frozen spinach is not the fresh one, as in shopping(). */
export const goodId = (r: Pick<ShopRow, 'key' | 'name'>): string =>
  INGR[r.key as IngrId]?.cat === 'fryst' ? `fryst:${r.key}` : kind(r.name);

/** A good the visitor can tick. `keys`: every ShopRow.key it can have on a list. `n`: how many kits use it. */
export interface Good { id: string; name: string; keys: string[]; n: number }

const box = (kit: Kit, protein = kit.protein[0], carb = kit.carb, veg = kit.veg): BoxCalc => {
  const pr = byId(PROTEINS, protein);
  return calcBox({ i: 0, id: '', kit, protein: pr, method: DEFAULT_METHOD(pr), carb: byId(CARBS, carb), veg: byId(VEGS, veg) } satisfies Box, DEFAULT_PLAN, null);
};

let all: Map<string, Good> | undefined;
/** Every good any kit, protein, carb or veg brings, most used first. From single boxes: a list for several merges rows and drops keys. */
export function goods(): ReadonlyMap<string, Good> {
  if (all) return all;
  const m = new Map<string, Good>();
  const add = (c: BoxCalc, n: 0 | 1) => {
    const rows = shopping([c]);
    for (const r of rows) {
      // "Pickles, hackade" would read as two goods in a list of names.
      const id = goodId(r), name = r.name.split(', ')[0], g = m.get(id) ?? { id, name, keys: [], n: 0 };
      if (!g.keys.includes(r.key)) g.keys.push(r.key);
      if (name.length < g.name.length) g.name = name;
      m.set(id, g);
    }
    if (n) for (const id of new Set(rows.map(goodId))) m.get(id)!.n++;
  };
  for (const k of KITS) add(box(k), 1);
  for (const p of PROTEINS) add(box(KITS[0], p.id), 0);
  for (const c of CARBS) add(box(KITS[0], undefined, c.id), 0);
  for (const v of VEGS) add(box(KITS[0], undefined, undefined, v.id), 0);
  return (all = new Map([...m].sort(([, a], [, b]) => b.n - a.n || a.name.localeCompare(b.name, 'sv'))));
}

/** Ids of the goods at home: one ticked key is enough, whichever page it was ticked on. */
export const atHome = (have: Have): Set<string> => new Set(!Object.values(have).some(Boolean) ? [] : [...goods().values()].filter((g) => g.keys.some((k) => have[k])).map((g) => g.id));

/** Every key of each good at home: a tick saved under one unit must also reach a row in the other. Unknown keys stay. */
export const wholeGoods = (have: Have): Record<string, boolean> =>
  ({ ...have, ...Object.fromEntries([...atHome(have)].flatMap((id) => goods().get(id)!.keys.map((k) => [k, true]))) });

/** Everything one box needs, each good once. */
export const boxGoods = (c: BoxCalc): Good[] => [...new Set(shopping([c]).map(goodId))].map((id) => goods().get(id)!);

/** The goods of a box still to buy. `got`: ids in the batch already or at home. */
export const toBuy = (c: BoxCalc, got: ReadonlySet<string>): Good[] => boxGoods(c).filter((g) => !got.has(g.id));

/** Fewest goods to buy first, the cheaper one on a tie. */
export const leastToBuy = (xs: readonly KitCard[], n: (x: KitCard) => number): KitCard[] => cheapest(xs).sort((a, b) => n(a) - n(b));
