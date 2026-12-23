// Weekly price fetch: `node scripts/prices.ts`. Writes src/lib/prices.json, which the app imports at build time.
// Ordinary price per ingredient and chain (Willys, Coop; none for ICA and Lidl), plus this week's offers per store (Umeå and the three metro regions) and Lidl's national ones. No worker:
// .github/workflows/prices.yml runs it and redeploys.
// Fetched pages are data only: ICA's embedded object is parsed as JSON after stripping two JS constructs, never evaluated.
import { writeFileSync } from 'node:fs';
import { BUY, type IngrId } from '../src/lib/data.ts';
import { CHAINS, matches, pieceKrKg, type Chain, type Offer, type Prices, type Shelf, type Store } from '../src/lib/price.ts';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128 Safari/537.36';
// [id, name, region]. The metro regions get one store per chain, the biggest format (Patrik 2026-10-03: not the corner shop):
// offers barely differ between stores of a chain (2026-10-03: Willys 100 % per format, ICA Maxi 92–96 %, Stora Coop 90–100 %
// shared between Umeå and the metros), so one Maxi and one Stora Coop catch the local ones. Ids: willys.se/axfood/rest/store,
// ica.se/butiker/maxi/, Coop's store API (ledgerAccountNumber). Names must be unique: offers point at their store by name.
const WILLYS = [[2203, 'Willys Ersboda', 'Umeå'], [2276, 'Willys Umeå Syd', 'Umeå'], [2333, 'Willys Klockarbäcken', 'Umeå'], [2872, 'Willys Hemma Rådhusesplanaden', 'Umeå'],
  [2252, 'Willys Port 73', 'Stockholm'], [2111, 'Willys Gamlestaden', 'Göteborg'], [2253, 'Willys Mobilia', 'Malmö']] as const;
const ICA = [
  ['maxi-ica-stormarknad-umea-1003828', 'Maxi ICA Stormarknad', 'Umeå'], ['ica-kvantum-ersboda-1106008', 'ICA Kvantum Ersboda', 'Umeå'],
  ['ica-kvantum-kronoparken-1004229', 'ICA Kvantum Kronoparken', 'Umeå'], ['ica-kvantum-mariehem-1003786', 'ICA Kvantum Mariehem', 'Umeå'],
  ['ica-supermarket-alidhem-1004111', 'ICA Supermarket Ålidhem', 'Umeå'], ['ica-supermarket-boleang-1004302', 'ICA Supermarket Boleäng', 'Umeå'],
  ['ica-supermarket-city-umea-1003465', 'ICA Supermarket City', 'Umeå'], ['ica-supermarket-teg-1003487', 'ICA Supermarket Teg', 'Umeå'],
  ['maxi-ica-stormarknad-solna-1003380', 'Maxi ICA Solna', 'Stockholm'], ['maxi-ica-stormarknad-goteborg-1004219', 'Maxi ICA Göteborg', 'Göteborg'],
  ['maxi-ica-stormarknad-malmo-1004492', 'Maxi ICA Malmö', 'Malmö'],
] as const;
const COOP = [[232400, 'Stora Coop Avion', 'Umeå'], [231400, 'Stora Coop Ersboda', 'Umeå'], [235660, 'Stora Coop Tomtebo', 'Umeå'], [235560, 'Coop City Umeå', 'Umeå'],
  [252700, 'Stora Coop Bromma', 'Stockholm'], [252600, 'Stora Coop Backaplan', 'Göteborg'], [105860, 'Stora Coop Stadion', 'Malmö']] as const;

// "59:90 kr/kg", "87,90 kr", "72:73-100:00/kg" -> first number.
const num = (s: string | null | undefined) => {
  const m = String(s ?? '').replace(/\s/g, '').match(/\d+(?:[.,:]\d+)?/);
  return m ? Number(m[0].replace(/[,:]/, '.')) : NaN;
};
const perKg = (s: string | null | undefined) => (/\/(kg|l)\b|kr\/kg/.test(String(s)) ? num(s) : NaN);
const r2 = (v: number) => Math.round(v * 100) / 100;
const ok = (v: number) => Number.isFinite(v) && v > 0;

async function get(url: string, json = true): Promise<any> {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: json ? 'application/json' : 'text/html' } });
    if (r.ok) return json ? r.json() : r.text();
    if (i >= 2 || r.status < 500) throw new Error(`${r.status} ${url}`);
    await new Promise((f) => setTimeout(f, 2000));
  }
}

const ids = Object.keys(BUY) as IngrId[];
const match = (name: string) => ids.filter((id) => matches(id, name));

// ---------- Ordinary prices, per chain ----------
// Willys: national prices. Coop: coop.se's online shop (the Umeå stores have none), for every Coop store.
// ICA: none. Its online shop sits behind an AWS WAF bot challenge (tested 2026-09-26), which we do not work around, so ICA
// stores only contribute offers and can't be priced as a whole basket.
// Coop's API wants the public frontend keys coop.se ships in its own page config; read from the page each run, never stored.
const home: string = await get('https://www.coop.se/', false);
const coopKey = home.match(/"dkeKey":"([0-9a-f]{32})"/)?.[1];
const coopSearchKey = home.match(/"extApimSubscriptionKey":"([0-9a-f]{32})"/)?.[1];
if (!coopKey || !coopSearchKey) console.log('Coop: nycklarna saknas på coop.se, hoppar över det som saknas');

type Hit = Shelf;
const willys = async (q: string): Promise<Hit[]> => {
  const j = await get(`https://www.willys.se/search?q=${encodeURIComponent(q)}&size=60`);
  return (j.results ?? []).filter((x: any) => /^(kg|l)$/.test(x.comparePriceUnit ?? ''))
    .map((x: any) => ({ krKg: num(x.comparePrice), kr: x.priceValue, pack: x.displayVolume ?? '', name: x.name, brand: x.manufacturer ?? '', code: x.code }));
};
const coop = async (q: string): Promise<Hit[]> => {
  if (!coopSearchKey) return [];
  const r = await fetch('https://external.api.coop.se/personalization/search/products?api-version=v1&store=251300&direct=false', {
    method: 'POST', headers: { 'User-Agent': UA, 'Ocp-Apim-Subscription-Key': coopSearchKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: q, resultsOptions: { skip: 0, take: 40 } }),
  });
  if (!r.ok) return [];
  const j = await r.json() as any;
  return (j.results?.items ?? []).filter((x: any) => /^(kg|l|liter)$/i.test(x.comparativePriceUnit?.unit ?? '')) // Coop says "liter"
    .map((x: any) => ({ krKg: x.comparativePriceData?.b2cPrice, kr: x.salesPriceData?.b2cPrice, pack: x.packageSizeInformation ?? '', name: x.name ?? '', brand: x.manufacturerName ?? '', code: String(x.id ?? '') }));
};
const FETCH: Record<Chain, (q: string) => Promise<Hit[]>> = { Willys: willys, ICA: async () => [], Coop: coop, Lidl: async () => [] };

const shelf: Record<Chain, Partial<Record<IngrId, Shelf>>> = { Willys: {}, ICA: {}, Coop: {}, Lidl: {} };
for (const id of ids) {
  await Promise.all(CHAINS.map(async (chain) => {
    const hits = await FETCH[chain](BUY[id][0]).catch((e) => { console.log(`${chain} ${id}: ${e.message}`); return []; });
    // Floor 3 kr/kg: the cheapest real item is onions at ~10; below that is a per-gram price on a weighed item (Coop nötfärs 0,20).
    const best = hits.filter((x) => x.krKg >= 3 && matches(id, x.name)).sort((a, b) => a.krKg - b.krKg)[0];
    if (best) shelf[chain][id] = { ...best, krKg: r2(best.krKg) };
  }));
  if (!CHAINS.some((c) => shelf[c][id])) console.log(`ingen träff: ${id} (${BUY[id][0]})`);
}

// ---------- Offers ----------
const offers: Offer[] = [];
// Coop lists one offer under several sorting groups: one row per store, name and price.
const seen = new Set<string>();
// `piece`: no kr/kg in the source, only a price per piece (Lidl "/st"); priced by the ingredient's piece weight, or dropped.
const push = (o: Omit<Offer, 'ingr'>, piece?: { kr: number; old?: number }) => {
  const k = `${o.store}|${o.name}|${o.krKg}|${o.label}`;
  if ((!ok(o.krKg) && !piece) || seen.has(k)) return;
  seen.add(k);
  for (const ingr of match(o.name)) {
    if (ok(o.krKg)) { offers.push({ ingr, ...o }); continue; }
    const krKg = pieceKrKg(ingr, piece!.kr);
    if (ok(krKg)) offers.push({ ingr, ...o, krKg, ordKrKg: piece!.old && piece!.old > piece!.kr ? r2(krKg * piece!.old / piece!.kr) : undefined });
  }
};

for (const [store, storeName] of WILLYS) {
  const j = await get(`https://www.willys.se/search/campaigns/offline?q=${store}&type=PERSONAL_GENERAL&page=0&size=500`);
  for (const x of j.results ?? []) {
    const p = x.potentialPromotions?.[0];
    if (!p) continue;
    const krKg = perKg(p.comparePrice);
    // Ordinary price per kg: the promo per kg scaled by ordinary unit price / promo unit price ("3 för 66" = 22 each).
    const n = Number(String(p.conditionLabel ?? '').match(/^(\d+) för/)?.[1] ?? 1);
    const promoUnit = num(p.rewardLabel) / n;
    const ord = x.priceUnit === 'kr/kg' ? num(x.price) : krKg * num(x.price) / promoUnit;
    push({ chain: 'Willys', store: storeName, name: x.name, brand: x.manufacturer ?? '', pack: x.displayVolume ?? '', krKg, ordKrKg: ok(ord) && r2(ord) > krKg ? r2(ord) : undefined,
      label: [p.conditionLabel, p.rewardLabel].filter(Boolean).join(' '), member: p.campaignType === 'LOYALTY', until: p.endDate?.replace(/(\d+)\/(\d+)-(\d+)/, '$3-$2-$1') ?? '' });
  }
}

for (const [slug, storeName] of ICA) {
  // ponytail: ICA's offer pages answer 403 to scripts since 2026-10-29 (bot wall, not worked around); skip the store so the rest still updates.
  const h: string | null = await get(`https://www.ica.se/erbjudanden/${slug}/`, false).catch((e) => { console.log(`ICA ${storeName}: ${e.message}, hoppar över`); return null; });
  if (h === null) continue;
  const i = h.indexOf('window.__INITIAL_DATA__');
  if (i < 0) { console.log(`inga erbjudanden hittades: ${storeName}`); continue; }
  const s = h.slice(h.indexOf('{', i), h.indexOf('</script>', i));
  const d = JSON.parse(s.slice(0, s.lastIndexOf('}') + 1).replace(/\bundefined\b/g, 'null').replace(/new (Map|Set)\((\[[^()]*\])\)/g, '$2'));
  for (const x of d.offers?.weeklyOffers ?? []) {
    const m = x.details?.mechanicInfo ?? '';
    const krKg = ok(perKg(x.comparisonPrice)) ? perKg(x.comparisonPrice) : / kr\/kg$/.test(m) ? num(m) : NaN;
    const q = x.parsedMechanics?.quantity || 1;
    const promoUnit = num(x.parsedMechanics?.value2) / q;
    const ord = krKg * num(x.stores?.[0]?.regularPrice) / (/ kr\/kg$/.test(m) ? krKg : promoUnit);
    push({ chain: 'ICA', store: storeName, name: x.details.name, brand: String(x.details.brand ?? '').split('.')[0], pack: x.details.packageInformation ?? '', krKg,
      ordKrKg: ok(ord) && ord > krKg ? r2(ord) : undefined, label: m, member: (x.traits ?? []).includes('Stammis'), until: String(x.validTo ?? '').slice(0, 10) });
  }
}

// Coop: no ordinary price in the API, so only the shelf comparison applies. Per kg from the comparison text, a kg price,
// or the price over a single stated weight ("1 kg.", "800 g").
const grams = (a: string) => { const m = String(a).replace(/\s/g, '').match(/^(?:ca)?(\d+(?:[.,]\d+)?)(kg|g|l|ml|dl)\.?$/i);
  return m ? Number(m[1].replace(',', '.')) * { kg: 1000, g: 1, l: 1000, ml: 1, dl: 100 }[m[2].toLowerCase() as 'kg'] : NaN; };
for (const [store, storeName] of coopKey ? COOP : []) {
  const r = await fetch(`https://external.api.coop.se/dke/offers/sorting-groups/${store}?api-version=v3&clustered=true&grouped=true`,
    { headers: { 'User-Agent': UA, 'Ocp-Apim-Subscription-Key': coopKey! } });
  if (!r.ok) { console.log(`Coop ${storeName}: ${r.status}`); continue; }
  const j = await r.json() as any;
  for (const x of (j.sortingGroups ?? []).flatMap((g: any) => g.offers ?? [])) {
    const c = x.content ?? {}, pi = x.priceInformation ?? {};
    const each = pi.discountValue / (pi.quantity || 1);
    const krKg = ok(perKg(c.comparativePriceText)) ? perKg(c.comparativePriceText) : pi.unit === 'kg' ? pi.discountValue : each / (grams(c.amountInformation) / 1000);
    push({ chain: 'Coop', store: storeName, name: c.title ?? '', brand: String(c.brand ?? '').split('/').pop()!.trim(), pack: c.amountInformation ?? '', krKg: r2(krKg),
      label: pi.quantity > 1 ? `${pi.quantity} för ${pi.discountValue} kr` : `${pi.discountValue} kr`, member: !!pi.isMemberPrice, until: String(x.campaignEndDate ?? '').slice(0, 10) });
  }
}

// Lidl: national offers, no ordinary prices (so Lidl is like ICA: in the overview, never a whole basket). Since November 2026
// (the last offers came 2026-10-26) the offers sit on the food category pages (/h/<slug>/h<id>), linked from the "Mat & dryck"
// section of lidl.se's menu; the weekly /c/<slug>/a<id> pages are gone. Each product sits in a `data-grid-data` attribute as
// JSON, the same item can sit on two pages (`seen` drops the copy). Only offers that have started count.
const LIDL = 'Lidl';
const lidlHome: string = await get('https://www.lidl.se/', false).catch((e) => { console.log(`Lidl: ${e.message}`); return ''; });
const food = lidlHome.slice(lidlHome.indexOf('head-link">Mat &amp; dryck'), lidlHome.indexOf('head-link"', lidlHome.indexOf('head-link">Mat &amp; dryck') + 10));
const lidlPages = [...new Set([...food.matchAll(/href="(\/h\/[a-z0-9-]+\/h\d+)"/g)].map((m) => m[1]))];
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const now = Date.now() / 1000;
for (const path of lidlPages) {
  const h: string = await get(`https://www.lidl.se${path}`, false).catch(() => '');
  for (const [, attr] of h.matchAll(/data-grid-data="([^"]*)"/g)) {
    const x = JSON.parse(unesc(attr));
    if (!['Food', 'F+V'].includes(x.keyfacts?.analyticsCategory) || !(x.storeStartDate <= now)) continue; // F+V = frukt och grönt
    // Plain price, or a Lidl Plus price when that is all there is.
    const plus = !x.price?.price && x.lidlPlus?.[0]?.price;
    const p = plus || x.price;
    if (!p?.price) continue;
    const base = String(p.basePrice?.text ?? '');
    // "/kg (Ca 1,2 kg)" is a kg price with a weight hint, "109,83 kr/kg" a comparison price, "/st" a piece price (priced in
    // push by the ingredient's piece weight), else price over the pack weight.
    const krKg = /^\/(kg|l)\b/.test(base) ? p.price : ok(perKg(base)) ? perKg(base) : p.price / (grams(p.packaging?.text ?? '') / 1000);
    const old = p.oldPrice ?? p.discount?.deletedPrice;
    const piece = /^\/st\b/.test(base) ? { kr: p.price, old: ok(old) ? old : undefined } : undefined;
    push({ chain: 'Lidl', store: LIDL, name: String(x.title ?? '').trim(), brand: String(x.brand?.name ?? ''), pack: p.packaging?.text ?? '', krKg: r2(krKg),
      ordKrKg: ok(old) && old > p.price ? r2(krKg * old / p.price) : undefined, label: `${String(p.price).replace('.', ',')} kr${base.startsWith('/') ? base.split(' ')[0] : ''}`,
      member: !!plus, until: new Date(x.storeEndDate * 1000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' }) }, piece);
  }
}
if (lidlHome && !lidlPages.length) console.log('Lidl: inga matsidor under Mat & dryck på lidl.se');

const stores: Store[] = [...WILLYS.map(([, name, region]) => ({ chain: 'Willys' as const, name, region })), ...ICA.map(([, name, region]) => ({ chain: 'ICA' as const, name, region })),
  ...(coopKey ? COOP : []).map(([, name, region]) => ({ chain: 'Coop' as const, name, region })), ...(lidlPages.length ? [{ chain: 'Lidl' as const, name: LIDL }] : [])];
const out: Prices = { at: new Date().toISOString().slice(0, 10), stores, shelf, offers };
writeFileSync(new URL('../src/lib/prices.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(`${CHAINS.map((c) => `${c} ${Object.keys(shelf[c]).length}`).join(', ')} av ${ids.length} hyllpriser, ${offers.length} erbjudanden på ${new Set(offers.map((o) => o.ingr)).size} ingredienser`);
