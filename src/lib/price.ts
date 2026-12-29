// Prices: what a box costs and where this week's deals are. Pure, no React. Data from scripts/prices.ts (prices.json).
// Only ingredients with an id and a weight count; spices, lime and herbs "efter smak" are left out (and say so in the UI).
// A dish is priced at the cheapest single store (Patrik 2026-09-26: shop it all in one place, not five items in five stores).
import { BUY, INGR, type IngrId } from './data.ts';
import type { BoxCalc, ShopRow } from './calc.ts';
import raw from './prices.json' with { type: 'json' };

export type Chain = 'Willys' | 'ICA' | 'Coop' | 'Lidl';
/** A chain's ordinary price for an ingredient: its cheapest matching product per kg or litre. */
export interface Shelf { krKg: number; kr: number; pack: string; name: string; brand: string; code: string }
export interface Offer {
  ingr: IngrId; chain: Chain; store: string; name: string; brand: string; pack: string;
  krKg: number; ordKrKg?: number; label: string; member: boolean; until: string; // until = last valid day, YYYY-MM-DD
}
/** No region = national (Lidl): shown everywhere. */
export interface Store { chain: Chain; name: string; region?: Region }
export const REGIONS = ['Umeå', 'Stockholm', 'Göteborg', 'Malmö'] as const;
export type Region = (typeof REGIONS)[number];
export interface Prices { at: string; stores: Store[]; shelf: Record<Chain, Partial<Record<IngrId, Shelf>>>; offers: Offer[] }
export const PRICES = raw as Prices;
export const CHAINS: readonly Chain[] = ['Willys', 'ICA', 'Coop', 'Lidl'];

// Product names in lower case without accents or a leading "färsk/fryst/svensk", so "Färsk nötfärs" is "notfars".
export const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/^((farsk|fryst|svensk)a? )+/, '').trim();
const PET = /kattmat|hundmat|hundgodis|kattgodis|\bhund|\bkatt/;
export function matches(id: IngrId, name: string): boolean {
  const [, re, not] = BUY[id];
  const n = norm(name);
  return new RegExp(re).test(n) && !(not && new RegExp(not).test(n)) && !PET.test(n);
}

/**
 * The prices as seen from one region: its own stores plus the national ones, and only their offers. Ordinary prices are
 * national, so everything else works unchanged on the result. A store with no region in the file counts as Umeå (files
 * written before regions, 2026-10-03).
 */
export function forRegion(P: Prices, region: Region): Prices {
  const stores = P.stores.filter((s) => s.chain === 'Lidl' || (s.region ?? 'Umeå') === region);
  const names = new Set(stores.map((s) => s.name));
  return { ...P, stores, offers: P.offers.filter((o) => names.has(o.store)) };
}

// ---------- Price per ingredient ----------

export interface Price { krKg: number; chain: Chain; offer?: Offer }
/** Offers still valid on `today` (YYYY-MM-DD), cheapest first. */
export const live = (P: Prices, today: string) => P.offers.filter((o) => o.until >= today).sort((a, b) => a.krKg - b.krKg);

/** The usual cheapest: the lowest ordinary price across the chains. */
export function regular(P: Prices, id: IngrId): Price | null {
  let best: Price | null = null;
  for (const chain of CHAINS) { const s = P.shelf[chain]?.[id]; if (s && (!best || s.krKg < best.krKg)) best = { krKg: s.krKg, chain }; }
  return best;
}

/** Cheapest anywhere this week: the best offer if it beats the usual cheapest. For the ingredient overview only. */
export function unit(P: Prices, id: IngrId, offers: readonly Offer[]): Price | null {
  const reg = regular(P, id);
  const offer = offers.find((o) => o.ingr === id);
  return offer && (!reg || offer.krKg < reg.krKg) ? { krKg: offer.krKg, chain: offer.chain, offer } : reg;
}

/** What one store charges: its own offer if cheaper than its chain's ordinary price. */
export function atStore(P: Prices, s: Store, id: IngrId, offers: readonly Offer[]): Price | null {
  const shelf = P.shelf[s.chain]?.[id];
  const offer = offers.find((o) => o.ingr === id && o.store === s.name);
  if (offer && (!shelf || offer.krKg < shelf.krKg)) return { krKg: offer.krKg, chain: s.chain, offer };
  return shelf ? { krKg: shelf.krKg, chain: s.chain } : null;
}

// ---------- Baskets ----------

export interface Need { ingr: IngrId; g: number }
/** Weighed ingredients of some boxes, `n` of each. */
export const needs = (boxes: readonly { c: BoxCalc; n: number }[]): Need[] => {
  const m = new Map<IngrId, number>();
  for (const { c, n } of boxes) for (const x of c.parts) if (x.ingr && (x.u === 'g' || x.u === 'ml')) m.set(x.ingr, (m.get(x.ingr) ?? 0) + x.q * n);
  return [...m].map(([ingr, g]) => ({ ingr, g }));
};

export interface Basket { kr: number; store: Store; deals: Offer[]; missing: string[]; elsewhere: string[] }
/**
 * The cheapest single store for everything in `need`. Ingredients no chain sells are left out (`missing`). A store has to
 * carry all the rest; if none does, the store with fewest gaps wins and the gaps are priced at the usual cheapest (`elsewhere`).
 */
export function basket(need: readonly Need[], P: Prices, offers: readonly Offer[]): Basket | null {
  const known = need.filter((x) => regular(P, x.ingr));
  const missing = need.filter((x) => !regular(P, x.ingr)).map((x) => INGR[x.ingr].name);
  let best: (Basket & { gaps: number }) | null = null;
  // A chain without ordinary prices (ICA, Lidl, see scripts/prices.ts) can't be priced as a whole basket.
  for (const store of P.stores.filter((s) => Object.keys(P.shelf[s.chain] ?? {}).length)) {
    let kr = 0;
    const deals: Offer[] = [], elsewhere: string[] = [];
    for (const x of known) {
      const u = atStore(P, store, x.ingr, offers) ?? regular(P, x.ingr)!;
      if (!atStore(P, store, x.ingr, offers)) elsewhere.push(INGR[x.ingr].name);
      kr += (x.g / 1000) * u.krKg;
      if (u.offer) deals.push(u.offer);
    }
    const gaps = elsewhere.length;
    if (!best || gaps < best.gaps || (gaps === best.gaps && kr < best.kr)) best = { kr, store, deals, missing, elsewhere, gaps };
  }
  return best;
}

/** One box at its cheapest single store. */
export const boxCost = (c: BoxCalc, P: Prices, offers: readonly Offer[]) => basket(needs([{ c, n: 1 }]), P, offers);

const UNIT: Record<string, number> = { kg: 1000, l: 1000, dl: 100, cl: 10, g: 1, ml: 1 };
/** "2 för 35 kr" is a price only for who buys two: does `g` (or ml) cover that many packs? No, if the pack size can't be read. */
function reached(o: Offer, g: number): boolean {
  const n = o.label.match(/^(\d+) för/)?.[1];
  if (!n) return true;
  const [, size, u] = o.pack.toLowerCase().match(/([\d.,]+)\s*(kg|dl|cl|ml|l|g)\b/) ?? [];
  return !!u && g >= Number(n) * Number(size.replace(',', '.')) * UNIT[u];
}

/** What a shopping row costs at one store: whole packs, or the need where nothing comes in packs. Null = no price anywhere. */
function rowCost(r: ShopRow, P: Prices, offers: readonly Offer[], store: Store): (Price & { kr: number }) | null {
  if (!(r.key in INGR)) return null;
  const g = r.packs.length ? r.packs.reduce((s, p) => s + p.n * p.size, 0) : r.need;
  const u = atStore(P, store, r.key as IngrId, offers.filter((o) => reached(o, g))) ?? regular(P, r.key as IngrId);
  return u && { ...u, kr: (g / 1000) * u.krKg };
}

/**
 * Cost is what the boxes consume (Patrik 2026-09-26: most jars are already at home). This is the "if you lack them" figure:
 * pantry jars, sauces and oils (skafferi, not the protein or carb) in whole packs, at the given store.
 * Rows marked "Har hemma" (`have`, by row key) are not lacking, so they are left out.
 */
export function pantryCost(rows: readonly ShopRow[], P: Prices, offers: readonly Offer[], store: Store, have: Readonly<Record<string, boolean>> = {}): { kr: number; n: number } {
  let kr = 0, n = 0;
  for (const r of rows) {
    if (have[r.key] || r.cat !== 'skafferi' || r.role === 'protein' || r.role === 'carb') continue;
    const c = rowCost(r, P, offers, store);
    if (!c) continue;
    kr += c.kr;
    n++;
  }
  return { kr, n };
}

/** The shopping list at one chain. `rows`: price per row key; `gaps`: priced at another chain; `unpriced`: no price anywhere, not in `kr`. */
export interface ListPrice { store: Store; kr: number; rows: Record<string, Price & { kr: number }>; gaps: number; unpriced: number; tied: number }
/**
 * What the weighed rows left to buy cost, per chain with ordinary prices, at the chain's best store: fewest gaps, then
 * lowest total. Each row is in whole kronor, so the rows on screen add up to `kr`. `tied`: how many of the chain's stores
 * there are when every one has the same price on every row, else 0.
 */
export function listPrices(rows: readonly ShopRow[], P: Prices, offers: readonly Offer[], have: Readonly<Record<string, boolean>> = {}): ListPrice[] {
  const buy = rows.filter((r) => !have[r.key] && (r.u === 'g' || r.u === 'ml'));
  return CHAINS.filter((c) => Object.keys(P.shelf[c] ?? {}).length).flatMap((chain) => {
    const all = P.stores.filter((s) => s.chain === chain).map((store) => {
      const x: ListPrice = { store, kr: 0, rows: {}, gaps: 0, unpriced: 0, tied: 0 };
      for (const r of buy) {
        const c = rowCost(r, P, offers, store);
        if (!c) { x.unpriced++; continue; }
        const kr = Math.max(1, Math.round(c.kr)); // a splash of oil is not free
        x.rows[r.key] = { ...c, kr };
        x.kr += kr;
        if (c.chain !== chain) x.gaps++;
      }
      return x;
    });
    if (!all.length) return [];
    const best = all.reduce((a, b) => (b.gaps < a.gaps || (b.gaps === a.gaps && b.kr < a.kr) ? b : a));
    const same = all.every((x) => Object.keys(best.rows).every((k) => x.rows[k].kr === best.rows[k].kr));
    return [{ ...best, tied: same ? all.length : 0 }];
  });
}

// ---------- Deals overview ----------

export interface Deal { id: IngrId; best: Offer; all: Offer[]; vsShelf?: number; vsOrd?: number }
/**
 * One row per ingredient on offer somewhere this week: the best offer, every store's offer, and how much cheaper it is
 * than the usual cheapest (lowest ordinary price across chains) and than the product's own ordinary price. 0.25 = 25 %.
 */
export function deals(P: Prices, offers: readonly Offer[]): Deal[] {
  const by = new Map<IngrId, Offer[]>();
  for (const o of offers) by.set(o.ingr, [...(by.get(o.ingr) ?? []), o]);
  return [...by].map(([id, all]) => {
    const best = all[0];
    const reg = regular(P, id)?.krKg;
    return { id, best, all, vsShelf: reg ? 1 - best.krKg / reg : undefined, vsOrd: best.ordKrKg ? 1 - best.krKg / best.ordKrKg : undefined };
  });
}

/** Kr/kg of an item sold per piece (Lidl "/st"), NaN for an ingredient without a piece weight (`Ingr.st`). */
export const pieceKrKg = (id: IngrId, kr: number) => { const g = INGR[id].st; return g ? Math.round((kr * 100000) / g) / 100 : NaN; };

/** Kronor per 100 g protein: kr/kg ÷ protein g per kg × 100 = krKg × 10 / protein per 100 g. */
export const krPerProtein = (id: IngrId, krKg: number) => (krKg * 10) / INGR[id].n[1];
