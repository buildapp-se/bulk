// Self-check: `node scripts/check.ts`. Prints one line per failure, exits non-zero on any.
// Expected numbers are hand-computed from the per-100 g values in data.ts (see comments).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { DEFAULT_METHOD, HOMEMADE, INGR, KITS, PROTEINS, CARBS, VEGS, byId, type Protein } from '../src/lib/data.ts';
import { activeClocks, addDays, afterTick, fmtAtStr, fmtClock, forgotten, ics, leftMs, MIN, nudge, pause, readyAt, resume, ringing, running, staleCook, start, zeroAt } from '../src/lib/clock.ts';
import { baseBatches, boxTypes, boxShare, calcBox, DEFAULT_PLAN, eatPerDay, fmtMin, fmtNeed, fmtPacks, fmtQty, isLong, migratePlan, missing, partMacro, pickPacks, pruneOverrides, recipes, resolveBoxes, schedule, shopping, spare, split, storage, targets, vegRoasted, type Box, type BoxCalc, type Plan, type Step } from '../src/lib/calc.ts';
import { cost, kind, kitJobs, nearZero, noun, prepTree, protPrep, type PNode } from '../src/lib/prep.ts';
import { cardProtein, cheapest, kitCards, perBox } from '../src/lib/kitprice.ts';
import { ANGLES, firstCards, ideas, nextIdea, planFor, type Idea } from '../src/lib/ideas.ts';
import { atHome as homeIds, boxGoods, goodId, goods, leastToBuy, toBuy } from '../src/lib/tobuy.ts';
import { dueIn, nextStep, shownStep, stepAfter } from '../src/lib/walk.ts';
import { atStore, basket, boxCost, CHAINS, deals, forRegion, krPerProtein, listPrices, live, matches, pieceKrKg, needs, norm, pantryCost, PRICES, regular, unit, type Prices, type Region } from '../src/lib/price.ts';
import type { ShopRow } from '../src/lib/calc.ts';
import { t as txt } from '../src/i18n/sv.ts';

const fails: string[] = [];
const eq = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol = 0.5) => {
  if (!(Math.abs(got - want) <= tol)) fails.push(`${name}: got ${got.toFixed(2)}, want ${want} ±${tol}`);
};

// Counts read as Swedish: singular only for exactly one (was "1 lådor", "1 smaker" in the header).
eq('plural', [txt.summary(1, 1), txt.summary(0, 2), txt.ing.title(1), txt.cook.summary(1, '1 h')], ['1 låda · 1 smak · ø', '0 lådor · 2 smaker · ø', 'Ingredienser för 1 låda', '1 plåt, ca 1 h från start till kylskåp.']);

// Distribution
eq('split 8/3', split(8, 3), [3, 3, 2]);
eq('default proteins', resolveBoxes(DEFAULT_PLAN).map((b) => b.protein?.id), ['kyckling', 'kyckling', 'kyckling', 'kyckling', 'notfars', 'notfars', 'notfars', 'notfars']);
// Protein per kit. Default 8 boxes: teriyaki 3, grekisk 3, texmex 2; kyckling 4, nötfärs 4.
// Teriyaki -> nötfärs uses 3 of nötfärs' 4; grekisk takes kyckling ×3, texmex the last nötfärs, then kyckling.
const pid = (p: Plan) => resolveBoxes(p).map((b) => b.protein?.id[0]);
eq('kit protein fixed', pid({ ...DEFAULT_PLAN, kitProtein: { teriyaki: 'notfars' } }), ['n', 'n', 'n', 'k', 'k', 'k', 'n', 'k']);
// A protein not selected in step 2 (lax) works too; the others share 4/4 over the remaining 6 boxes.
eq('kit protein unselected', pid({ ...DEFAULT_PLAN, kitProtein: { texmex: 'lax' } }), ['k', 'k', 'k', 'k', 'n', 'n', 'l', 'l']);
// Pinned protein that is also ticked in step 2 must not spill. Lax, kyckling, nötfärs share 3/3/2; tex-mex (2 boxes) pinned
// to lax leaves lax 1 over. Teriyaki takes kyckling ×3, grekisk has no listed protein left, so it gets nötfärs ×2 then kyckling.
eq('pinned protein stays in its kit', pid({ ...DEFAULT_PLAN, proteins: [{ id: 'lax', method: 'ugn' }, ...DEFAULT_PLAN.proteins], kitProtein: { texmex: 'lax' } }),
  ['k', 'k', 'k', 'n', 'n', 'k', 'l', 'l']);
// Veg mode Frysta: broccoli goes frozen, aubergine (freshOnly) is still roasted.
const frys: Plan = { ...DEFAULT_PLAN, vegMode: 'frysta', kits: ['teriyaki', 'moussaka'] };
const frysSch = schedule(resolveBoxes(frys).map((b) => calcBox(b, frys, null)), frys);
eq('frysta: aubergine still roasted', frysSch.steps.find((s) => s.id === 'veg')?.details, 'Aubergine på egen plåt.');
eq('frysta: broccoli frozen', calcBox(resolveBoxes(frys)[0], frys, null).parts.find((x) => x.role === 'veg')?.name, 'Broccoli (fryst)');
// Frozen veg goes into the box as it is: no cooked weight (2026-11-24, was the roasting yield, 140 g showed as ca 100 g).
const frozenVeg = calcBox(resolveBoxes(frys)[0], frys, null).parts.find((x) => x.role === 'veg')!;
eq('frysta: frozen weight, not cooked', [frozenVeg.q, frozenVeg.cooked, calcBox(resolveBoxes(DEFAULT_PLAN)[0], DEFAULT_PLAN, null).parts.find((x) => x.role === 'veg')?.cooked], [140, undefined, 100]);
eq('kit veg', resolveBoxes({ ...DEFAULT_PLAN, kitVeg: { teriyaki: 'haricots' } })[0].veg?.id, 'haricots');
const cleared: Plan = { ...DEFAULT_PLAN, overrides: { 'teriyaki:2': { protein: null } } };
eq('override clears slot', resolveBoxes(cleared)[2].protein, undefined);

// Stable box ids: default kit + its n-th box. Default 8 boxes = teriyaki 3, grekisk 3, texmex 2.
eq('box ids', resolveBoxes(DEFAULT_PLAN).map((b) => b.id), ['teriyaki:0', 'teriyaki:1', 'teriyaki:2', 'grekisk:0', 'grekisk:1', 'grekisk:2', 'texmex:0', 'texmex:1']);
// An edit on grekisk's first box (index 3) follows it: 10 boxes split 4/3/3 -> index 4; a 4th kit, 2/2/2/2 -> index 2;
// another protein moves nothing. Box ids are made from the default kit, so a kit override doesn't move the id either.
const pasta: Plan = { ...DEFAULT_PLAN, overrides: { 'grekisk:0': { carb: 'pasta', kit: 'chili' } } };
const carbAt = (p: Plan) => resolveBoxes(p).findIndex((b) => b.carb?.id === 'pasta');
eq('edit survives structure', [carbAt(pasta), carbAt({ ...pasta, boxes: 10 }), carbAt({ ...pasta, kits: [...pasta.kits, 'chili'] }),
  carbAt({ ...pasta, proteins: [...pasta.proteins, { id: 'lax', method: 'ugn' }] })], [3, 4, 2, 3]);
eq('kit override keeps id', resolveBoxes(pasta)[3].id, 'grekisk:0');
// Boxes that are gone lose their edits: 6 boxes = 2/2/2, no teriyaki:2; grekisk removed, no grekisk:0.
const two: Plan = { ...DEFAULT_PLAN, overrides: { 'teriyaki:2': { veg: 'spenat' }, 'grekisk:0': { veg: 'spenat' }, 'texmex:1': { veg: 'spenat' } } };
eq('prune gone boxes', [Object.keys(pruneOverrides({ ...two, boxes: 6 })), Object.keys(pruneOverrides({ ...two, kits: ['teriyaki', 'texmex'] }))],
  [['grekisk:0', 'texmex:1'], ['teriyaki:2', 'texmex:1']]);
// Migration v1 -> v2: index 3 was grekisk's first box, index 9 doesn't exist in 8 boxes and goes. The box looks the same after.
const v1 = { ...DEFAULT_PLAN, v: 1 as const, overrides: { 3: { carb: 'pasta' }, 9: { carb: 'ris' } } };
const v2 = migratePlan(v1);
eq('migrate v1', [v2.v, v2.overrides], [2, { 'grekisk:0': { carb: 'pasta' } }]);
eq('migrate keeps the box', resolveBoxes(v2)[3].carb?.id, 'pasta');
eq('migrate leaves v2 alone', migratePlan(pasta), pasta);
// A plan saved before a deploy removed a kit, protein, method, carb, veg or region crashed every page (byId throws).
const stale = { ...DEFAULT_PLAN, kits: ['teriyaki', 'borta'], proteins: [{ id: 'kyckling', method: 'airfryer' as 'ugn' }, { id: 'struts', method: 'ugn' as const }],
  kitProtein: { teriyaki: 'struts', borta: 'kyckling', grekisk: 'lax' }, kitCarb: { teriyaki: 'x' }, kitVeg: {}, region: 'Luleå' as 'Umeå',
  overrides: { 'teriyaki:0': { carb: 'x', veg: null, kit: 'grekisk' } } };
const fixed = migratePlan(stale);
eq('migrate drops unknown ids', [fixed.kits, fixed.proteins, fixed.kitProtein, fixed.kitCarb, fixed.region, fixed.overrides, resolveBoxes(fixed).length],
  [['teriyaki'], [{ id: 'kyckling', method: 'ugn' }], { grekisk: 'lax' }, {}, 'Umeå', { 'teriyaki:0': { veg: null, kit: 'grekisk' } }, 8]);
// A saved goal with an unknown kind or missing fields crashed every page (KIND[kind] undefined, NaN kcal).
const bent = migratePlan({ ...DEFAULT_PLAN, goal: { mode: 'advanced', kind: 'bulka' } as unknown as Plan['goal'] });
eq('migrate repairs the goal', [bent.goal, Number.isFinite(targets(bent.goal)!.kcal)], [{ ...DEFAULT_PLAN.goal, mode: 'advanced' }, true]);
eq('migrate keeps a good goal', migratePlan({ ...DEFAULT_PLAN, goal: { ...DEFAULT_PLAN.goal, kind: 'deff', weight: 90 } }).goal, { ...DEFAULT_PLAN.goal, kind: 'deff', weight: 90 });
// Every field survives when it is good and falls back on its own when it is bad; no goal at all gives the default.
const goalOf = (goal: unknown) => migratePlan({ ...DEFAULT_PLAN, goal: goal as Plan['goal'] }).goal;
const goodGoal: Plan['goal'] = { mode: 'advanced', kind: 'bulk', weight: 61, height: 171, age: 29, sex: 'k', activity: 1.375, perDay: 3, proteinBox: 44, kcalBox: 510 };
for (const g of [goodGoal, { ...goodGoal, sex: 'm', mode: 'off', proteinBox: null, kcalBox: null }] as Plan['goal'][]) eq(`migrate keeps goal ${g.sex}`, goalOf(g), g);
eq('migrate drops bad goal fields', goalOf({ mode: 'x', kind: 'x', weight: '61', height: NaN, age: null, sex: 'x', activity: {}, perDay: '3', proteinBox: '44', kcalBox: NaN }),
  { ...DEFAULT_PLAN.goal, proteinBox: null, kcalBox: null });
eq('migrate without a goal', goalOf(undefined), DEFAULT_PLAN.goal);

// One box: kyckling 175 g (ugn) + ris 60 g + broccoli 140 g rostad + teriyaki kit.
// Teriyaki sits on the asia base: teriyakisås 25 g + base soja 8 g.
// kcal: 182 + olja 40,22 + 212,4 + 50,4 + olja 32,18 + 27,5 + soja 5,76 + 52 + 17,19 = 619,65
// protein: 40,43 + 4,5 + 4,06 + 0,8 + soja 0,62 + 4,36 + 0,53 = 55,30
const box: Box = { i: 0, id: '', kit: byId(KITS, 'teriyaki'), protein: byId(PROTEINS, 'kyckling'), method: 'ugn', carb: byId(CARBS, 'ris'), veg: byId(VEGS, 'broccoli') };
const c = calcBox(box, DEFAULT_PLAN, null);
near('box kcal', c.m[0], 619.65);
near('box protein', c.m[1], 55.30, 0.05);
// The per-ingredient macros on Ingredienser (including the tray oil) add up to the box.
for (let i = 0; i < 4; i++) near(`parts add up ${i}`, c.parts.reduce((s, x) => s + (partMacro(x)?.[i] ?? 0), 0), c.m[i], 0.001);
near('kyckling part kcal', partMacro(c.parts[0])![0], 182, 0.001); // 175 g × 104 kcal/100 g

// Goal solver, fixed point: kyckling (50 - 17,49) / 0,231 = 140,7 -> 140 g,
// ris (700 - 362,8) / 3,54 = 95,3 -> 95 g; stable. Result: ca 50 g protein.
const solved = calcBox(box, DEFAULT_PLAN, { kcal: 700, protein: 50, dailyKcal: 0, dailyProtein: 0 });
eq('solved protein raw', solved.parts.find((x) => x.role === 'protein')?.q, 140);
eq('solved carb raw', solved.parts.find((x) => x.role === 'carb')?.q, 95);
near('solved hits protein goal', solved.m[1], 50, 1.5);
near('solved hits kcal goal', solved.m[0], 700, 15);

// Simple goal: 80 kg bulk -> 80 × 38 × 0,3 = 912 -> 910 kcal, 80 × 2 × 0,3 = 48 g.
const tg = targets({ ...DEFAULT_PLAN.goal, mode: 'simple', kind: 'bulk', weight: 80 });
eq('simple targets', tg && [tg.kcal, tg.protein], [910, 48]);

// Packages
eq('packs exact combo', pickPacks(1400, [500, 900, 1500]), [{ size: 900, n: 1 }, { size: 500, n: 1 }]);
eq('packs tie -> fewer', pickPacks(870, [500, 1000]), [{ size: 1000, n: 1 }]);
eq('packs none', pickPacks(0, [500]), []);

// Formatting
eq('fmt g', fmtQty(1234, 'g'), '1,2 kg');
eq('fmt small g exact', fmtQty(3, 'g'), '3 g');
// Default = Behåll, 75 kg: 75 × 33 × 0,3 = 742,5 -> 740 kcal, 75 × 1,8 × 0,3 = 40,5 -> 41 g.
const dflt = targets(DEFAULT_PLAN.goal);
eq('default is behåll', dflt && [dflt.kcal, dflt.protein], [740, 41]);
eq('fmt tsk->msk', fmtQty(4.5, 'tsk'), '1,5 msk');
eq('fmt ml->dl', fmtQty(250, 'ml'), '2,5 dl');

// Schedule: default plan, longest oven item is potatis 35 min.
const calcs = resolveBoxes(DEFAULT_PLAN).map((b) => calcBox(b, DEFAULT_PLAN, null));
const sch = schedule(calcs, DEFAULT_PLAN);
eq('oven out at', sch.steps.find((s) => s.id === 'out')?.t, 35);
const sv: Plan = { ...DEFAULT_PLAN, proteins: [{ id: 'kyckling', method: 'sousvide' }, { id: 'notfars', method: 'ugn' }] };
const svSch = schedule(resolveBoxes(sv).map((b) => calcBox(b, sv, null)), sv);
eq('sous vide starts before oven', svSch.steps.find((s) => s.id === 'sv-kyckling')?.t, -120);
// Karré rub scaled to the whole piece bought. 6 boxes of karré only -> one 1,5 kg pack.
// Per kg 1 tsk spiskummin, 1,5 tsk oregano (2,25 -> 2,5), 2 vitlök, 1,25 tsk salt (1,875 -> 2), 90 ml juice (135 -> 1,4 dl).
const k6: Plan = { ...DEFAULT_PLAN, boxes: 6, proteins: [{ id: 'flaskkarre', method: 'form' }] };
eq('karré rub for 1,5 kg', schedule(resolveBoxes(k6).map((b) => calcBox(b, k6, null)), k6).steps.find((s) => s.id === 'form-flaskkarre')?.rows?.map((r) => r.right),
  ['1,5 kg', '1,5 tsk', '2,5 tsk', '3 st', '2 tsk', '1,4 dl']);

// The karré's own seasoning is on the shopping list too, for the 1,5 kg piece (it was only in the cooking step, so no juice at home).
const k6Shop = shopping(resolveBoxes(k6).map((b) => calcBox(b, k6, null)));
eq('karré rub is bought', [k6Shop.find((r) => r.key === 'apelsin'), k6Shop.find((r) => r.key === 'salt|krm')].map((r) => r && fmtNeed(r)), ['1,4 dl', '2 tsk']);

// Splitting a base names each kit's share and its twist scaled to its boxes. 20 karré boxes, two krämiga kit -> 10 each.
// Svampsås per box: 50 ml Flora, 75 ml mjölk, ½ msk fond, ½ msk soja, ¼ tsk dijon; ×10.
const svMarry: Plan = { ...DEFAULT_PLAN, boxes: 20, kits: ['filips-svampsas', 'filips-marryme'], proteins: [{ id: 'flaskkarre', method: 'form' }] };
const kramC = resolveBoxes(svMarry).map((b) => calcBox(b, svMarry, null));
eq('split kram: svampsås row', schedule(kramC, svMarry).steps.find((s) => s.id === 'split-kram')?.rows?.[0].sub,
  '10 av 20 lådors bas · + flora matlagning 4 % 5 dl, lättmjölk 7,5 dl, kalvfond 5 msk, japansk soja 5 msk, dijonsenap 2,5 tsk');
// Recipe per dish: Philadelphia 25 g × 10.
eq('recipes: two dishes, base scaled', recipes(kramC).map((r) => [r.n, r.rows.find((x) => x.name === 'Philadelphia light')?.right]), [[10, '250 g'], [10, '250 g']]);
// Spare meat: taking "Gör N lådor" uses the karré already bought and needs no extra pack.
const sp = spare(kramC)[0];
const more: Plan = { ...svMarry, boxes: svMarry.boxes + (sp?.extra ?? 0) };
const spMore = shopping(resolveBoxes(more).map((b) => calcBox(b, more, null))).find((r) => r.key === 'flaskkarre')!;
eq('spare: more boxes, same karré bought', [sp?.extra > 0, spMore.packs.reduce((s, x) => s + x.n * x.size, 0)], [true, sp?.bought]);

// Clock times (local time, as on the phone). Default batch + karré i form: form -225, prep -45, potatis 0, klart 60.
// Klart 18:00 -> minute 0 = 17:00 -> form 17:00 - 3 h 45 = 13:15, prep 16:15.
const kp: Plan = { ...DEFAULT_PLAN, proteins: [{ id: 'flaskkarre', method: 'form' }, ...DEFAULT_PLAN.proteins] };
const ks = schedule(resolveBoxes(kp).map((b) => calcBox(b, kp, null)), kp).steps;
const span = (st: typeof ks) => [Math.min(...st.map((s) => s.t)), Math.max(...st.map((s) => s.t + s.dur))] as const;
const thu10 = new Date(2026, 8, 24, 10, 0).getTime(); // torsdag
// Day words are relative to the day the short session starts (as in Cook.tsx).
const hm = (st: typeof ks, zero: number, now: number, id: string) =>
  fmtAtStr(zero + st.find((s) => s.id === id)!.t * MIN, now, zero + Math.min(...st.filter((s) => !isLong(s)).map((s) => s.t)) * MIN);
const kz = zeroAt(...span(ks), thu10, null, '18:00');
eq('klart 18:00: times', ['form-flaskkarre', 'prep', 'form-up', 'carb-potatis', 'store'].map((id) => hm(ks, kz, thu10, id)), ['13:15', '16:15', '16:45', '17:00', '18:00']);
// Start now: the first step (the form) starts at 10:00, klart 14:45 (285 min later).
const nz = zeroAt(...span(ks), thu10, null, null);
eq('start now: times', ['form-flaskkarre', 'store'].map((id) => hm(ks, nz, thu10, id)), ['10:00', '14:45']);
// Karré sous vide at 20:00 Thursday, klart 18:00 -> Friday 18:00. Sous vide at -1080, klart at 60: 19 h before = Thursday 23:00.
const svk: Plan = { ...DEFAULT_PLAN, proteins: [{ id: 'flaskkarre', method: 'sousvide' }, ...DEFAULT_PLAN.proteins] };
const svs = schedule(resolveBoxes(svk).map((b) => calcBox(b, svk, null)), svk).steps;
const thu20 = new Date(2026, 8, 24, 20, 0).getTime();
const sz = zeroAt(...span(svs), thu20, null, '18:00');
eq('sous vide the evening before', [hm(svs, sz, thu20, 'sv-flaskkarre'), hm(svs, sz, thu20, 'store')], ['i kväll 23:00', '18:00']);
// Default batch (prep -30, klart 60) started at 22:30: only the step after midnight gets a day word.
const ds = sch.steps;
const d2230 = new Date(2026, 8, 24, 22, 30).getTime();
eq('evening batch past midnight', [hm(ds, zeroAt(...span(ds), d2230, null, null), d2230, 'prep'), hm(ds, zeroAt(...span(ds), d2230, null, null), d2230, 'store')], ['22:30', 'i morgon 00:00']);
eq('passed klart time is tomorrow', new Date(readyAt('18:00', new Date(2026, 8, 24, 19, 0).getTime())).getDate(), 25);
eq('day words', [new Date(2026, 8, 23, 23, 0), new Date(2026, 8, 25, 7, 0), new Date(2026, 8, 26, 7, 0)].map((d) => fmtAtStr(d.getTime(), thu20, 0)), ['i går 23:00', 'i morgon 07:00', 'lör 07:00']);
// Lax sous vide (45 min) ends with the oven (35), so it starts at -10; the bath is heated in prep.
const lx: Plan = { ...DEFAULT_PLAN, proteins: [{ id: 'lax', method: 'sousvide' }, ...DEFAULT_PLAN.proteins] };
const lxs = schedule(resolveBoxes(lx).map((b) => calcBox(b, lx, null)), lx).steps;
eq('lax sous vide timing', [lxs.find((s) => s.id === 'sv-lax')?.t, lxs.find((s) => s.id === 'prep')?.details.includes('badet på 52 °C')], [-10, true]);
eq('shopping has kyckling', shopping(calcs).some((r) => r.key === 'kycklingfile' && r.packs.length > 0), true);

// Bases. Mixed batch: 8 boxes over chili, keema (tomat) and teriyaki (asia) -> split 3/3/2.
// Tomato base is 100 g krossade per box and no kit adds its own, so 6 boxes need 600 g; asia soja 8 g × 2 = 16 g.
const mixed: Plan = { ...DEFAULT_PLAN, kits: ['chili', 'keema', 'teriyaki'] };
const mixedCalcs = resolveBoxes(mixed).map((b) => calcBox(b, mixed, null));
eq('base batches', baseBatches(mixedCalcs).map((x) => [x.base.id, x.n, x.kits.map((k) => `${k.kit.id}:${k.n}`)]), [['tomat', 6, ['chili:3', 'keema:3']], ['asia', 2, ['teriyaki:2']]]);
const need = (key: string) => shopping(mixedCalcs).find((r) => r.key === key)?.need;
eq('tomatbas krossade', need('krossade'), 600);
eq('asia soja', need('soja'), 16);
// Base + twist sum to the box: base kcal = krossade 22 + puré 8 × 0,84 = 6,72 + lök 30 × 0,39 = 11,7 -> 40,42.
const chili = mixedCalcs[0];
const noBase = calcBox({ ...chili.box, kit: { ...chili.box.kit!, base: undefined } }, mixed, null);
near('tomatbas kcal in box', chili.m[0] - noBase.m[0], 40.42, 0.01);
near('tomatbas protein in box', chili.m[1] - noBase.m[1], 0.8 + 0.352 + 0.36, 0.01);
const mixedSch = schedule(mixedCalcs, mixed).steps;
eq('split rows per kit', mixedSch.find((s) => s.id === 'split-tomat')?.rows?.map((r) => [r.name, r.right]), [['Chili con carne', '×3'], ['Keema matar', '×3']]);
eq('base rows scaled', mixedSch.find((s) => s.id === 'base-tomat')?.rows?.map((r) => r.right), ['600 g', '50 g', '180 g', '3 st']);
// One box on a shared base: the step said "för 1 lådor".
const oneBox = { ...mixed, boxes: 1 };
eq('base step singular', schedule(resolveBoxes(oneBox).map((b) => calcBox(b, oneBox, null)), oneBox).steps.find((s) => s.id.startsWith('base-'))?.title.endsWith('för 1 låda'), true);
eq('split step names kits', schedule(mixedCalcs, mixed).steps.find((s) => s.id === 'split-tomat')?.title, 'Dela tomatbasen i 2');

// Clocks: 20 min started at 0, paused at 5 min, resumed at 8 min, +1 min at 10 min -> ends at 20 + 3 + 1 = 24 min.
const M = 60000;
let ck = start(20, 0);
ck = pause(ck, 5 * M);
eq('paused keeps 15 min', leftMs(ck, 7 * M), 15 * M);
ck = resume(ck, 8 * M);
ck = nudge(ck, M, 10 * M);
eq('pause + nudge end', 'end' in ck && ck.end, 24 * M);
eq('rings at end', [ringing(ck, 24 * M - 1), ringing(ck, 24 * M)], [false, true]);
eq('forgotten only 12 h after it rang, never paused', [forgotten(ck, 24 * M + 12 * 60 * M), forgotten(ck, 24 * M + 12 * 60 * M + 1), forgotten({ left: 0 }, 1e12)], [false, true, false]);
// Progress is stale 12 h after the last tap or after the last clock rang; an 18 h bath never is while it runs. A start time
// left by a stopped timer is stale progress too; nothing at all never is.
const H = 3600000, ck0 = { done: {}, sub: {}, clocks: {}, at: null, last: H };
eq('stale cooking', [staleCook({ ...ck0, done: { a: true } }, 13 * H + 1), staleCook({ ...ck0, done: { a: true } }, 13 * H), staleCook({ ...ck0, clocks: { sv: { end: 19 * H } }, at: 0 }, 18 * H),
  staleCook({ ...ck0, clocks: { sv: { end: 19 * H } } }, 31 * H + 1), staleCook({ ...ck0, clocks: { a: { left: 5 } } }, 14 * H), staleCook({ ...ck0, at: 5 }, 14 * H), staleCook({ ...ck0, sub: { x: true } }, 14 * H),
  staleCook({ ...ck0, done: { a: false } }, 14 * H), staleCook({ ...ck0, done: { a: true }, last: null }, 14 * H), staleCook({ ...ck0, done: { a: true } }, 0)], [true, false, false, true, true, true, true, false, false, false]);
// A stray tap ticks a step off: its clock goes silent but stays, so un-ticking gives the time back. One that rang is spent,
// a ticked step's clock does not hold back "Förra tillagningen", and other steps' clocks are left alone.
const run2 = { a: { end: 10 }, b: { end: 5 }, c: { left: 3 } };
eq('tick keeps the clock', [activeClocks({ done: { a: true, b: false }, clocks: run2 }), afterTick(run2, 'a', 9), afterTick(run2, 'a', 10), afterTick(run2, 'c', 99)],
  [{ b: { end: 5 }, c: { left: 3 } }, run2, { b: { end: 5 }, c: { left: 3 } }, run2]);
eq('stale ignores a ticked clock', staleCook({ ...ck0, done: { sv: true }, clocks: { sv: { end: 19 * H } } }, 14 * H), true);
// "Ät senast" 3 days on is a date, not 72 h: 23:30 the Friday before summer time gave Tuesday, 00:30 before winter time the day too early.
const tz = process.env.TZ;
process.env.TZ = 'Europe/Stockholm';
eq('days across summer and winter time', [new Date(2027, 2, 26, 23, 30), new Date(2027, 9, 30, 0, 30), new Date(2026, 11, 30, 12, 0)].map((d) => new Date(addDays(d.getTime(), 3)).toLocaleString('sv-SE')),
  ['2027-03-29 23:30:00', '2027-11-02 00:30:00', '2027-01-02 12:00:00']);
if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
eq('+1 on a rung clock counts from now', nudge(ck, M, 30 * M), { end: 31 * M });
eq('−1 never below zero', nudge(start(0.5, 0), -M, 0), { end: 0 });
eq('clock format', [fmtClock(65_000), fmtClock(3_723_000), fmtClock(400)], ['1:05', '1:02:03', '0:01']);

// Vegetarian proteins. Halloumi (22,3 g P, 21,9 g fat/100 g) reaches 41 g P and 740 kcal only by cutting
// the potatoes to ~95 g: the box ends ~52 g fat, ~25 g carbs. Sojafärs lands on the plate like mince.
const veg: Plan = { ...DEFAULT_PLAN, proteins: [{ id: 'halloumi', method: 'ugn' }, { id: 'sojafars', method: 'ugn' }], kits: ['grekisk', 'chili'] };
const vegSch = schedule(resolveBoxes(veg).map((b) => calcBox(b, veg, null)), veg);
eq('veg proteins go to kits that list them', resolveBoxes(veg).map((b) => b.protein?.id), ['halloumi', 'halloumi', 'halloumi', 'halloumi', 'sojafars', 'sojafars', 'sojafars', 'sojafars']);
eq('halloumi and sojafärs in the oven', ['prot-halloumi', 'prot-sojafars'].map((id) => vegSch.steps.find((s) => s.id === id)?.temp), [200, 200]);
const hal = calcBox(resolveBoxes(veg)[0], veg, { kcal: 740, protein: 41, dailyKcal: 0, dailyProtein: 0 });
eq('halloumi: goal hit, carbs traded for fat', [Math.abs(hal.m[1] - 41) < 2, Math.abs(hal.m[0] - 740) < 15, hal.m[3] > 45, hal.m[2] < 30], [true, true, true, true]);

// Prep list, default plan (no goal): kyckling in the oven 4 × 175 g = 700 g, then carbs/veg needing knife work,
// then knife jobs, one row each. Asia base for 3 teriyaki boxes: 3 × ½ tsk ginger = 1,5 tsk, 3 × ½ clove; grekisk ×3 adds
// 3 × ½ clove -> vitlök 3 st. Teriyaki salladslök 3 × 1, grekisk gurka 3 × 50 g, tex-mex ×2 lime 2 × ¼.
const prep = sch.steps.find((s) => s.id === 'prep')!;
eq('prep rows', prep.rows?.map((r) => `${r.name}: ${r.right}`),
  ['Kyckling: 700 g', 'Potatisklyftor: 675 g', 'Broccoli: 420 g', 'Haricots verts: 330 g', 'Paprikamix: 280 g', 'Ingefära: 1,5 tsk', 'Vitlök: 3 st',
    'Salladslök: 3 st', 'Gurka: 150 g', 'Rödlök: efter smak', 'Lime: 0,5 st', 'Koriander: efter smak']);
eq('shared knife job names who', prep.rows?.find((r) => r.name === 'Vitlök')?.sub, 'asiatisk bas, Grekisk citron');
// Pad krapow ×8: base ½ tsk ingefära = 4 tsk (shown 1,5 msk), ½ clove + own 1½ = 16 st vitlök, 8 chili.
const kp8: Plan = { ...DEFAULT_PLAN, kits: ['krapow'] };
eq('krapow knife jobs', schedule(resolveBoxes(kp8).map((b) => calcBox(b, kp8, null)), kp8).steps.find((s) => s.id === 'prep')?.rows?.slice(-4).map((r) => `${r.name}: ${r.right}`),
  ['Ingefära: 1,5 msk', 'Vitlök: 16 st', 'Chili: 8 st', 'Basilika: efter smak']);
// Grekisk rödlök efter smak + buffalo 4 × ½ msk hackad rödlök.
const rb: Plan = { ...DEFAULT_PLAN, boxes: 8, kits: ['grekisk', 'filips-buffalo'] };
eq('knife amount + efter smak', schedule(resolveBoxes(rb).map((b) => calcBox(b, rb, null)), rb).steps.find((s) => s.id === 'prep')?.rows?.find((r) => r.name === 'Rödlök')?.right, '2 msk + efter smak');
eq('prep time scales, capped', prep.dur, 30);
eq('tomato base onion for 6 boxes', schedule(mixedCalcs, mixed).steps.find((s) => s.id === 'prep')?.rows?.find((r) => r.name.startsWith('Gul lök'))?.right, '180 g');
// Portions: one row per box type, cooked weights (kyckling 175 × 0,75 = 131 -> 130 g, ris 60 × 2,8 = 168 -> 170 g).
const portion = sch.steps.find((s) => s.id === 'portion')!;
eq('portion rows', portion.rows?.map((r) => `${r.name} ${r.right}`), ['Teriyaki ×3', 'Grekisk citron ×1', 'Grekisk citron ×2', 'Tex-mex ×2']);
eq('portion cooked weights', portion.rows?.[0].sub?.startsWith('Kyckling ca 130 g · Ris ca 170 g'), true);

// LV and label values (2026-09-29): each ingredient's share of one default box of a kit that uses it, per 100 g × grams.
const share = (kitId: string, ingr: string) => {
  const kit = byId(KITS, kitId);
  const b: Box = { i: 0, id: '', kit, protein: byId(PROTEINS, kit.protein[0]), method: 'ugn', carb: byId(CARBS, kit.carb), veg: byId(VEGS, kit.veg) };
  return calcBox(b, DEFAULT_PLAN, null).parts.filter((x) => x.ingr === ingr).reduce((s, x) => [s[0] + partMacro(x)![0], s[1] + partMacro(x)![1]], [0, 0]);
};
const shareIs = (name: string, got: number[], kcal: number, prot: number) => { near(`${name} kcal`, got[0], kcal, 0.01); near(`${name} protein`, got[1], prot, 0.01); };
shareIs('bulgur 60 g (LV 829)', share('shawarma', 'bulgur'), 60 * 3.53, 60 * 0.123); // 211,8 / 7,38 (was 205,2 / 7,38)
shareIs('matvete 60 g (etikett)', share('kryddbonor', 'matvete'), 60 * 3.5, 60 * 0.1); // 210 / 6 (was 210 / 7,5)
shareIs('bbq-sås 30 g (etikett)', share('bbq', 'bbq'), 30 * 1.68, 30 * 0.006); // 50,4 / 0,18 (was 45 / 0,3)
shareIs('ostronsås 9 g (etikett)', share('krapow', 'ostronsas'), 9 * 0.77, 9 * 0.026); // 6,93 / 0,234 (was 9,9 / 0,18)
// Marry me: base 25 g + mix 5 g Philadelphia = 30 g; 80 ml Flora 4 %.
shareIs('philadelphia 30 g (etikett)', share('filips-marryme', 'philadelphia'), 30 * 1.45, 30 * 0.072); // 43,5 / 2,16
shareIs('flora 4 % 80 ml (etikett)', share('filips-marryme', 'mildamat'), 80 * 0.6, 80 * 0.011); // 48 / 0,88 (was 49,6 / 2,4)
shareIs('mini fraiche 33 g (LV 2046)', share('filips-currymango', 'minifraiche'), 33 * 0.84, 33 * 0.038); // 27,72 / 1,254
// 2026-10-06: fifteen more estimates replaced (LV API and labels on willys.se).
shareIs('turkisk yoghurt 30 g (LV 6113)', share('kryddbonor', 'yoghurt'), 30 * 1.09, 30 * 0.036); // 32,7 / 1,08 (was 28,5 / 1,05)
shareIs('ärtor och morötter 75 g (LV 388)', share('shepherd', 'artmorot'), 75 * 0.6, 75 * 0.037); // 45 / 2,775
shareIs('soltorkade 15 g (LV 4938)', share('toscansk', 'soltorkade'), 15 * 1.67, 15 * 0.094); // 25,05 / 1,41 (was 30 / 0,6)
shareIs('sirap 10 g (LV 1894)', share('kalpudding', 'sirap'), 10 * 3.23, 0);
shareIs('lingonsylt 20 g (LV 1798)', share('kalpudding', 'lingon'), 20 * 1.48, 20 * 0.002); // 29,6 (was 36)
shareIs('lättmjölk 65 ml (LV 151)', share('filips-currymango', 'lattmjolk'), 65 * 0.39, 65 * 0.036);
shareIs('ajvar 12 g (LV 417)', share('filips-ajvar', 'ajvar'), 12 * 0.7, 12 * 0.012);
shareIs('mager ost 6 g (LV 95)', share('filips-philly', 'ost'), 6 * 2.87, 6 * 0.304);
shareIs('grekisk yoghurt 20 g (etikett)', share('gochujang', 'grekisk'), 20 * 0.59, 20 * 0.095); // 11,8 / 1,9
shareIs('gochujang 15 g (etikett)', share('gochujang', 'gochujang'), 15 * 2.18, 15 * 0.043); // 32,7 / 0,645
shareIs('chipotlepasta 8 g (etikett)', share('chipotle', 'chipotle'), 8 * 0.43, 8 * 0.018);
shareIs('sriracha 5 g (etikett)', share('jordnot', 'sriracha'), 5 * 1.39, 5 * 0.023);
shareIs('röd kebabsås 10 g (etikett)', share('filips-kebab', 'kebabsas'), 10 * 1.7, 10 * 0.016); // 17 / 0,16 (was 12 / 0,1)
// Estimates left on purpose, see BACKLOG: a new 'est' must be a decision, not a slip.
eq('remaining estimates', Object.entries(INGR).filter(([, x]) => x.src === 'est').map(([id]) => id), ['coleslaw', 'kesella', 'pbpulver', 'hotsauce']);
// Every label value names its product.
for (const [id, x] of Object.entries(INGR)) if (x.src === 'etikett' && !x.label) fails.push(`etikett utan källa: ${id}`);

// Data integrity: every kit/protein/carb/veg ingredient exists, every kit default resolves.
for (const k of KITS) { byId(CARBS, k.carb); byId(VEGS, k.veg); k.protein.forEach((p) => byId(PROTEINS, p)); }

// Prep tree: knife jobs count once. Kyckling whole in the oven = ½ job (slice at portioning), färs = 0, lax in bitar = 1.
eq('prep kyckling', [protPrep(byId(PROTEINS, 'kyckling')).m, protPrep(byId(PROTEINS, 'kyckling')).job?.w], ['hel', 0.5]);
eq('prep nötfärs', protPrep(byId(PROTEINS, 'notfars')).job, undefined);
eq('prep lax', protPrep(byId(PROTEINS, 'lax')).job?.w, 1);
// Keema: base gul lök + vitlök, own riven ingefära + koriander.
eq('prep keema jobs', kitJobs(byId(KITS, 'keema')).map((j) => j.key), ['gul lök', 'vitlök', 'ingefära', 'koriander']);
// Teriyaki + sweet chili share the asia base (ingefära, vitlök) and salladslök; sweet chili's ingefära is the base's: 3 + ½.
// Ingredients: soja, ingefära, vitlök (base), teriyakisås, edamame, sesam, salladslök, sweet chilisås, kycklingfilé = 9. One pot.
const kyc = byId(PROTEINS, 'kyckling');
const tc = cost([{ kit: byId(KITS, 'teriyaki'), protein: kyc }, { kit: byId(KITS, 'sweetchili'), protein: kyc }]);
eq('prep shared cost', [tc.knife, tc.ingr, tc.pots], [3.5, 9, 1]);
// Lax: pesto needs no knife, teriyaki + sweet chili share ingefära, vitlök, salladslök, dill och citron has its own three.
const lt = prepTree(byId(PROTEINS, 'lax'));
const show = (n: PNode): unknown => [n.jobs.map((j) => j.key), n.kits.map((k) => k.id), n.kids.map(show)];
eq('prep lax tree', show(lt), [['lax'], ['pesto'], [
  [['ingefära', 'vitlök', 'salladslök'], ['teriyaki', 'sweetchili'], []],
  [['citron', 'dill', 'rödlök'], ['dill'], []],
]]);
// Every kit ends up in exactly one leaf of its protein's tree.
const leaves = (n: PNode): string[] => [...n.kits.map((k) => k.id), ...n.kids.flatMap(leaves)];
for (const p of PROTEINS) eq(`prep tree ${p.id} leaves`, leaves(prepTree(p)).sort(), KITS.filter((k) => k.protein.includes(p.id)).map((k) => k.id).sort());
// Whole fillets go in the oven session with their own step and count on the trays.
const hel: Plan = { ...DEFAULT_PLAN, proteins: [{ id: 'kyckling', method: 'hel' }, { id: 'notfars', method: 'ugn' }] };
const helSch = schedule(resolveBoxes(hel).map((b) => calcBox(b, hel, null)), hel);
eq('hel step', helSch.steps.find((s) => s.id === 'prot-kyckling-hel')?.dur, 25);
eq('hel on trays', helSch.trays, schedule(resolveBoxes(DEFAULT_PLAN).map((b) => calcBox(b, DEFAULT_PLAN, null)), DEFAULT_PLAN).trays);
// Frying pan (2026-10-06): a stove step that ends with the oven (out at 35, 10 min -> starts at 25), off the trays,
// with the same oil per gram as the tray. The oven stays the default and the prep tree's choice.
const pan: Plan = { ...DEFAULT_PLAN, proteins: [{ id: 'kyckling', method: 'ugn' }, { id: 'notfars', method: 'panna' }] };
const panCalcs = resolveBoxes(pan).map((b) => calcBox(b, pan, null));
const panSch = schedule(panCalcs, pan);
const panStep = panSch.steps.find((s) => s.id === 'panna-notfars');
eq('pan step', [panStep?.track, panStep?.t, panStep?.dur, panStep?.what], ['spis', 25, 10, 'Nötfärs i stekpannan']);
eq('pan has no oven step', panSch.steps.some((s) => s.id === 'prot-notfars'), false);
const panBox = panCalcs.find((c) => c.box.protein?.id === 'notfars')!;
near('pan oil', panBox.parts.filter((x) => x.role === 'olja' && x.q === 175 * (13 / 500)).length, 1, 0);
eq('pan is never the default', PROTEINS.filter((p) => p.methods.panna).map((p) => [DEFAULT_METHOD(p), protPrep(p).m].includes('panna')), [false, false, false, false, false]);

// Prices, on a fixed table so the weekly fetch never moves the numbers. The same teriyaki box as above:
// kyckling 175 g, olja 4,55 + 3,64 g, ris 60 g, broccoli 140 g, soja 8 g (base), teriyaki 25 g, edamame 40 g, sesam 3 g.
// Two Willys stores (A has kyckling on offer at 80), one Coop, one ICA with a live broccoli offer but no ordinary prices.
const shelfOf = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([id, krKg]) => [id, { krKg, kr: 0, pack: '', name: id, brand: '', code: '' }]));
const offer = (ingr: string, chain: 'Willys' | 'ICA' | 'Coop', store: string, krKg: number, until: string, ordKrKg?: number) =>
  ({ ingr, chain, store, name: ingr, brand: '', pack: '', krKg, ordKrKg, label: '', member: false, until }) as Prices['offers'][number];
const FIX: Prices = {
  at: '2026-09-26',
  stores: [{ chain: 'Willys', name: 'A' }, { chain: 'Willys', name: 'B' }, { chain: 'Coop', name: 'C' }, { chain: 'ICA', name: 'I' }],
  shelf: {
    Willys: shelfOf({ kycklingfile: 100, ris: 20, broccoli: 30, teriyaki: 100, soja: 50, edamame: 60, sesam: 70, olja: 20 }),
    Coop: shelfOf({ kycklingfile: 90, ris: 25, broccoli: 30, teriyaki: 100, soja: 50, edamame: 60, sesam: 70, olja: 20, gochujang: 200 }),
    ICA: {}, Lidl: {},
  },
  offers: [offer('kycklingfile', 'Willys', 'A', 80, '2026-09-27', 110), offer('broccoli', 'ICA', 'I', 5, '2026-09-27'), offer('ris', 'Willys', 'B', 1, '2026-09-20')],
};
const fixLive = live(FIX, '2026-09-26');
eq('expired offer dropped', fixLive.map((o) => o.ingr), ['broccoli', 'kycklingfile']);
// Willys B: 17,5 + olja 8,19 g × 20 = 0,1638 + ris 1,2 + 4,2 + 0,4 + 2,5 + 2,4 + 0,21 = 28,5738.
// Willys A: kyckling at 80 = 14 instead of 17,5 -> 25,0738. Coop: kyckling 15,75, ris 1,5 -> 27,1238.
// ICA's 5 kr broccoli is not used: ICA has no ordinary prices, so it can't sell the whole box, and one store buys it all.
const one = boxCost(c, FIX, fixLive)!;
eq('box at one store', one.store.name, 'A');
near('box price one store', one.kr, 25.0738, 0.001);
eq('box deals', one.deals.map((o) => o.ingr), ['kycklingfile']);
near('box price no offers', boxCost(c, FIX, [])!.kr, 27.1238, 0.001);
// Lidl has offers but no ordinary prices, like ICA: a 10 kr/kg kyckling at Lidl shows in the overview but the box stays at A.
const withLidl: Prices = { ...FIX, stores: [...FIX.stores, { chain: 'Lidl', name: 'L' }], offers: [...FIX.offers, { ...offer('kycklingfile', 'Willys', 'L', 10, '2026-09-27'), chain: 'Lidl' }] };
const lidlLive = live(withLidl, '2026-09-26');
eq('lidl never a whole basket', [boxCost(c, withLidl, lidlLive)!.store.name, deals(withLidl, lidlLive).find((d) => d.id === 'kycklingfile')!.best.store], ['A', 'L']);
// Regions: a Stockholm Coop with kyckling at 50 must never price a box for Umeå, and wins for Stockholm.
// Stockholm sees only S + Lidl; S is Coop, so the box costs 27,1238 - 15,75 + 0,175 × 50 = 20,1238.
// A file without regions (written before 2026-10-03) counts its stores as Umeå.
const reg: Prices = { ...FIX, stores: [...FIX.stores.map((s) => ({ ...s, region: 'Umeå' as const })), { chain: 'Coop', name: 'S', region: 'Stockholm' }, { chain: 'Lidl', name: 'L' }],
  offers: [...FIX.offers, { ...offer('kycklingfile', 'Coop', 'S', 50, '2026-09-27') }] };
const inRegion = (r: Region) => { const P = forRegion(reg, r); return boxCost(c, P, live(P, '2026-09-26'))!; };
eq('umeå never sees stockholm', [inRegion('Umeå').store.name, forRegion(reg, 'Umeå').stores.map((s) => s.name)], ['A', ['A', 'B', 'C', 'I', 'L']]);
eq('stockholm store wins there', inRegion('Stockholm').store.name, 'S');
near('stockholm box price', inRegion('Stockholm').kr, 20.1238, 0.001);
eq('old file = umeå', forRegion(FIX, 'Umeå').stores.length, 4);
eq('old file has no stockholm stores', forRegion(FIX, 'Stockholm').stores.length, 0);
// A store missing an ingredient loses to one that has everything: gochujang only at Coop. 100 g × 200 + 1 kg × 90 = 110.
const g = basket([{ ingr: 'gochujang', g: 100 }, { ingr: 'kycklingfile', g: 1000 }], FIX, fixLive)!;
eq('complete store wins', [g.store.name, g.elsewhere], ['C', []]);
near('complete store price', g.kr, 110, 0.001);
// Pantry if you lack it, at store A: whole packs of skafferi kit items only. Teriyakisås 50 g -> one 250 g pack at 100 = 25;
// soja 16 g with no packs -> 0,8. Ris (carb) and kyckling (kött) never count.
const rows = [
  { key: 'teriyaki', need: 50, cat: 'skafferi', role: 'kit', packs: pickPacks(50, [250, 500]) },
  { key: 'soja', need: 16, cat: 'skafferi', role: 'bas', packs: [] },
  { key: 'ris', need: 120, cat: 'skafferi', role: 'carb', packs: pickPacks(120, [1000]) },
  { key: 'kycklingfile', need: 350, cat: 'kött', role: 'protein', packs: pickPacks(350, [500]) },
] as unknown as ShopRow[];
eq('pantry cost', pantryCost(rows, FIX, fixLive, one.store), { kr: 25.8, n: 2 });
// The whole list per chain, whole packs, each row in whole kronor. Willys A: kyckling 500 g on offer at 80 = 40 (B 50, Coop 45),
// ris 1 kg = 20 (Coop 25), soja 16 g without packs = 0,8 -> 1, teriyaki 250 g = 25, broccoli 750 g × 30 = 22,5 -> 23,
// gochujang 100 g only at Coop = 20. Kokosmjölk has no price anywhere, lime no weight. ICA's broccoli at 5 is never used.
const listRow = (key: string, need: number, sizes: number[], u = 'g') => ({ key, need, u, packs: sizes.length ? pickPacks(need, sizes) : [] }) as unknown as ShopRow;
const LR = [listRow('kycklingfile', 350, [500]), listRow('ris', 120, [1000]), listRow('soja', 16, []), listRow('teriyaki', 50, [250, 500]), listRow('broccoli', 700, [750]),
  listRow('gochujang', 100, []), listRow('kokosmjolk', 400, [], 'ml'), listRow('Lime|st', 1, [], 'st')];
const listOf = (...a: Parameters<typeof listPrices>) => listPrices(...a).map((x) => [x.store.name, x.kr, x.gaps, x.unpriced, x.tied]);
const lp = listPrices(LR, withLidl, lidlLive);
eq('list per chain', listOf(LR, withLidl, lidlLive), [['A', 129, 1, 1, 0], ['C', 139, 0, 1, 1]]);
eq('list rows', lp.map((x) => Object.values(x.rows).map((r) => r.kr)), [[40, 20, 1, 25, 23, 20], [45, 25, 1, 25, 23, 20]]);
eq('list offer only at its store, gap from Coop', [lp[0].rows.kycklingfile.offer?.store, lp[1].rows.kycklingfile.offer, lp[0].rows.gochujang.chain, 'kokosmjolk' in lp[0].rows], ['A', undefined, 'Coop', false]);
eq('list tie without the offer', listOf(LR, FIX, [])[0], ['A', 139, 1, 1, 2]);
eq('list: fewest gaps before price', listOf(LR, FIX, [...fixLive, offer('gochujang', 'Willys', 'B', 300, '2026-09-27')])[0], ['B', 149, 0, 1, 0]);
eq('list without what is at home', [listOf(LR, FIX, fixLive, { kycklingfile: true, kokosmjolk: true, gochujang: true })[0], listOf(LR, FIX, fixLive, Object.fromEntries(LR.map((r) => [r.key, true])))[0]], [['A', 69, 0, 0, 2], ['A', 0, 0, 0, 2]]);
// "2 för" of 500 g packs is 1 kg: 700 g of broccoli can't have it (30 × 0,75 = 22,5 -> 23), 1 kg can (10). An unreadable pack never counts.
const multi = (pack: string) => [{ ...offer('broccoli', 'Willys', 'A', 10, '2026-09-27'), label: '2 för 10 kr', pack }];
eq('list: a multi-buy needs that much on the list', [[750, '500 g.'], [1000, '500 g.'], [1000, '0,5 kg'], [1000, '']].map(([g, pack]) => listPrices([listRow('broccoli', 700, [g as number])], FIX, multi(pack as string))[0].kr), [23, 10, 10, 30]);
eq('list: a splash is not free', listPrices([listRow('olja', 8, [])], FIX, [])[0].kr, 1);
// Ready batches, on a fixed table at one Coop: proteins 100 kr/kg, everything else 30, linser 20, so the cheapest batch has
// lentils. With fläskfärs at 1 kr/kg it has fläskfärs too, so the prices decide.
const flat = (o: Record<string, number>): Prices => ({ at: '', stores: [{ chain: 'Coop', name: 'C' }], offers: [], shelf: { Coop: shelfOf({ ...Object.fromEntries(Object.keys(INGR).map((id) => [id, PROTEINS.some((p) => p.ingr === id) ? 100 : 30])), linser: 20, ...o }), Willys: {}, ICA: {}, Lidl: {} } });
const IP = flat({});
const ideaOf = (p: Partial<Plan>, P = IP) => ideas({ ...DEFAULT_PLAN, ...p }, P, []);
/** A batch counted from scratch, the way the pages do. */
const fresh0 = (p: Plan) => {
  const cs = resolveBoxes(p).map((b) => calcBox(b, p, targets(p.goal)));
  const s = schedule(cs, p);
  return { kr: basket(needs(cs.map((c) => ({ c, n: 1 }))), IP, [])!.kr / p.boxes, list: listPrices(shopping(cs), IP, [])[0].kr, min: s.total, rows: shopping(cs).length, warn: s.warnings.length, miss: cs.some((c) => c.missing.length) };
};
const base0 = ideaOf({});
eq('ideas: every angle has some', ANGLES.map((a) => base0[a].length > 20), [true, true, true]);
// Cheapest of ALL pairs, not only of the shortlist, counted from scratch.
const allPairs = KITS.filter((k) => !k.id.startsWith('filips-')).flatMap((kit) => kit.protein.map((id) => ({ kit, protein: byId(PROTEINS, id) })))
  .flatMap((x, i, xs) => xs.slice(i + 1).filter((y) => y.kit !== x.kit && y.protein !== x.protein).map((y) => [x, y]));
const krs = allPairs.flatMap((picks) => {
  const p = planFor(DEFAULT_PLAN, picks), g = targets(p.goal)!, cs = resolveBoxes(p).map((b) => calcBox(b, p, g));
  return schedule(cs, p).warnings.length || cs.some((c) => c.m[1] < g.protein - 3 || Math.abs(c.m[0] - g.kcal) > 60) ? [] : [fresh0(p).kr];
});
near('ideas: cheapest pair wins', base0.billig[0].kr, Math.min(...krs), 1e-9);
eq('ideas: the prices decide', [base0, ideaOf({}, flat({ flaskfars: 1 }))].map((x) => ['linser', 'flaskfars'].map((id) => x.billig[0].picks.some((y) => y.protein.id === id))), [[true, false], [true, true]]);
// An ingredient nobody sells makes a batch look cheaper than it is: those come after every batch with a full price.
const noPrice = flat({}); delete noPrice.shelf.Coop.spenat;
const gaps = ideaOf({}, noPrice).billig.map((x) => basket(needs(resolveBoxes(planFor(DEFAULT_PLAN, x.picks)).map((b) => ({ c: calcBox(b, DEFAULT_PLAN, targets(DEFAULT_PLAN.goal)), n: 1 }))), noPrice, [])!.missing.length);
eq('ideas: a missing price never wins', gaps, [...gaps].sort((x, y) => x - y));
const CASES: Record<string, Partial<Plan>> = {
  default: {}, two: { boxes: 2 }, odd: { boxes: 9 }, forty: { boxes: 40 }, off: { goal: { ...DEFAULT_PLAN.goal, mode: 'off' } },
  advanced: { goal: { ...DEFAULT_PLAN.goal, mode: 'advanced', kind: 'deff' } }, frysta: { vegMode: 'frysta' },
};
for (const [name, o] of Object.entries(CASES)) {
  const p = { ...DEFAULT_PLAN, ...o }, all = ideaOf(o);
  const every = ANGLES.flatMap((a) => all[a]);
  eq(`ideas ${name}: two kits, two proteins, no filips`, every.filter(({ picks: [x, y] }) => x.kit === y.kit || x.protein === y.protein || `${x.kit.id}${y.kit.id}`.includes('filips-')).length, 0);
  // The card shows what the plan becomes; warnings come last in every angle.
  const f = every.map((x) => fresh0(planFor(p, x.picks)));
  eq(`ideas ${name}: figures = the plan's`, every.filter((x, i) => Math.abs(x.kr - f[i].kr) > 1e-9 || x.list !== f[i].list || x.chain !== 'Coop' || x.min !== f[i].min || x.rows !== f[i].rows || f[i].miss).map((x) => x.id), []);
  const by = (k: 'kr' | 'min' | 'rows', xs: Idea[]) => xs.every((x, i) => { if (!i) return true; const [w, v] = [xs[i - 1], x].map((y) => f[every.indexOf(y)]); return w.warn < v.warn || (w.warn === v.warn && w[k] <= v[k] + 1e-9); });
  eq(`ideas ${name}: ranked`, [by('kr', all.billig), by('min', all.snabb), by('rows', all.kort)], [true, true, true]);
  const cards = Object.values(firstCards(all));
  eq(`ideas ${name}: three cards, six kits`, new Set(cards.flatMap((x) => x.picks.map((y) => y.kit.id))).size, 6);
}
eq('ideas: one box, impossible goal, no prices', [ideaOf({ boxes: 1 }), ideaOf({ goal: { ...DEFAULT_PLAN.goal, proteinBox: 80, kcalBox: 300 } }), ideas(DEFAULT_PLAN, { ...IP, stores: [] }, [])].map((x) => [ANGLES.map((a) => x[a].length), Object.values(firstCards(x)).filter(Boolean).length]), Array(3).fill([[0, 0, 0], 0]));
// Two chains with this week's prices: card and list name the same chain and total, also with something at home.
const umea = forRegion(PRICES, 'Umeå'), umeaLive = live(umea, PRICES.at), atHome = { ris: true, olivolja: true };
const oneCard = firstCards(ideas(DEFAULT_PLAN, umea, umeaLive, atHome)).billig!;
const cardShop = (() => { const p = planFor(DEFAULT_PLAN, oneCard.picks); return resolveBoxes(p).map((b) => calcBox(b, p, targets(p.goal))); })();
eq('idea total = list total', [oneCard.chain, oneCard.list], [basket(needs(boxTypes(cardShop)), umea, umeaLive)!.store.chain, listPrices(shopping(cardShop), umea, umeaLive, atHome).find((x) => x.store.chain === oneCard.chain)!.kr]);
const pickedCard = (chain: string) => firstCards(ideas(DEFAULT_PLAN, umea, umeaLive, atHome, chain)).billig!;
eq('idea total follows the picked chain', ['Willys', 'Coop', 'ICA', 'x'].map((c) => [pickedCard(c).id === oneCard.id, pickedCard(c).chain, pickedCard(c).list]),
  ['Willys', 'Coop', oneCard.chain, oneCard.chain].map((c) => [true, c, listPrices(shopping(cardShop), umea, umeaLive, atHome).find((x) => x.store.chain === c)!.kr]));
eq('ideas: the plan\'s own kits do not matter', JSON.stringify(ideaOf({ kits: ['chili'], proteins: [], kitProtein: { chili: 'lax' }, kitCarb: { tikka: 'mos' }, kitVeg: { tikka: 'majs' }, overrides: { 'chili:0': { kit: null } } })) === JSON.stringify(base0), true);
const mineP: Plan = { ...DEFAULT_PLAN, boxes: 6, region: 'Malmö', vegMode: 'frysta', goal: { ...DEFAULT_PLAN.goal, weight: 90 }, kitCarb: { tikka: 'mos' }, overrides: { 'tikka:0': { veg: null } } };
const duo = [{ kit: byId(KITS, 'tikka'), protein: byId(PROTEINS, 'linser') }, { kit: byId(KITS, 'krapow'), protein: byId(PROTEINS, 'kyckling') }];
// Kit cards on Välj, on the same fixed table.
const kitP = (p: Partial<Plan>, id = 'teriyaki') => cardProtein(byId(KITS, id), { ...DEFAULT_PLAN, ...p }).id;
const ticks = (...ids: string[]) => ({ proteins: ids.map((id) => ({ id, method: DEFAULT_METHOD(byId(PROTEINS, id)) })) });
eq('kit card protein: pinned, ticked, the kit\'s own order, a ticked one it does not suit, default', [kitP({ ...ticks('kyckling'), kitProtein: { teriyaki: 'linser' } }), kitP(ticks('notfars', 'lax')), kitP(ticks('lax', 'kyckling')), kitP(ticks('notfars')), kitP(ticks())],
  ['linser', 'lax', 'kyckling', 'notfars', 'kyckling']);
const cardsOf = (p: Partial<Plan>, P = IP) => { const q = { ...DEFAULT_PLAN, ...p }; return kitCards(q, targets(q.goal), P, []); };
const byKit = (xs: ReturnType<typeof kitCards>, id: string) => xs.find((x) => x.kit.id === id)!;
eq('kit card: the method and choices of the plan', (({ box: b }) => [b.method, b.carb!.id, b.veg!.id])(byKit(cardsOf({ proteins: [{ id: 'kyckling', method: 'panna' }], kitCarb: { teriyaki: 'bulgur' }, kitVeg: { teriyaki: 'majs' } }), 'teriyaki').c), ['panna', 'bulgur', 'majs']);
// Also when no ticked protein suits the kit: resolveBoxes hands it a ticked one, so the card must not price another.
eq('kit card protein = picked, every kit and protein', KITS.flatMap((kit) => PROTEINS.filter((pr) => {
  const p: Plan = { ...DEFAULT_PLAN, ...ticks(pr.id), kits: [kit.id] };
  return cardProtein(kit, p).id !== resolveBoxes(p)[0].protein!.id;
}).map((pr) => `${kit.id}/${pr.id}`)), []);
// The card's figures are the ones the kit gets when it is picked: one kit, one protein, every box.
for (const kit of KITS) {
  const p: Plan = { ...DEFAULT_PLAN, ...ticks(kit.protein[0]), kits: [kit.id] }, x = byKit(cardsOf(p), kit.id), cs = resolveBoxes(p).map((b) => calcBox(b, p, targets(p.goal)));
  eq(`kit card ${kit.id} = picked`, [Math.abs(perBox(cs, IP, [])!.kr - x.cost!.kr) < 1e-9, cs[0].m], [true, x.c.m]);
}
const sortedCards = (P: Prices) => cheapest(cardsOf({}, P)).map((x) => [!x.cost ? 2 : x.cost.low ? 1 : 0, x.cost?.kr ?? 0]);
const rising = (xs: number[][]) => xs.every((x, i) => !i || x[0] > xs[i - 1][0] || (x[0] === xs[i - 1][0] && x[1] >= xs[i - 1][1]));
const gapCards = sortedCards(noPrice);
eq('cheapest kits: rising, a missing price after every full one', [rising(sortedCards(IP)), rising(gapCards), gapCards.length, new Set(gapCards.map((x) => x[0])).size, sortedCards(IP).at(-1)![0]], [true, true, KITS.length, 2, 0]);
eq('cheapest kits: picking one changes nothing', JSON.stringify(cardsOf({ kits: ['dahl', 'pesto'], boxes: 3 })) === JSON.stringify(cardsOf({})), true);
eq('kit cards without prices', cardsOf({}, { ...IP, stores: [] }).every((x) => x.cost === null), true);
// Minst att köpa. Default plan, nothing at home: read by hand off the kits' rows in data.ts. Carnitas is on karré and kyckling,
// cooked here with kyckling, on the same rice and spices as the batch.
const idsOf = (p: Plan) => new Set(shopping(resolveBoxes(p).map((b) => calcBox(b, p, targets(p.goal)))).map(goodId));
const inBatch = idsOf(DEFAULT_PLAN), kitBox = new Map(cardsOf({}).map((x) => [x.kit.id, x]));
const buyOf = (id: string, have: Record<string, boolean> = {}) => toBuy(kitBox.get(id)!.c, new Set([...inBatch, ...homeIds(have)])).map((g) => g.name);
eq('to buy: default plan', [buyOf('carnitas'), buyOf('sweetchili'), buyOf('krapow')], [[], ['Sweet chilisås'], ['Ostronsås', 'Socker', 'Färsk chili', 'Basilika']]);
eq('to buy: text', [buyOf('krapow'), buyOf('filips-burger').slice(-2), ['BBQ-sås', "Frank's RedHot", 'Grekisk yoghurt 0,2 %', 'Ris', 'Philadelphia light', 'Salt', 'Dill']].map((x) => txt.kits.names(x).replaceAll('\u00a0', ' ')), ['ostronsås, socker, färsk chili, basilika', 'pickles, gul lök', "BBQ-sås, Frank's RedHot, grekisk yoghurt 0,2 %, ris, Philadelphia light, salt, dill"]);
// A tick lowers exactly the kits with the good, by one.
const buyDiff = (have: Record<string, boolean>) => KITS.filter((k) => buyOf(k.id).length !== buyOf(k.id, have).length).map((k) => [k.id, buyOf(k.id).length - buyOf(k.id, have).length]);
eq('to buy: ostronsås at home', [buyDiff({ ostronsas: true }), buyDiff({ ostronsas: false }), buyDiff({ borta: true })], [[['krapow', 1]], [], []]);
// One good, one chip, in whatever unit; frozen and fresh spinach are two.
const good = (id: string) => goods().get(id)!;
eq('goods: one per thing', [...['citron', 'basilika', 'rödlök'].map((id) => [good(id).name, [...good(id).keys].sort()]), [...goods().values()].filter((g) => /spenat/i.test(g.name)).map((g) => [g.name, g.keys])],
  [['Citron', ['citron|', 'citron|st']], ['Basilika', ['basilika|']], ['Rödlök', ['rödlök|', 'rödlök|krm']], [['Spenat', ['spenat']], ['Färsk spenat', ['spenat|']]]]);
eq('goods: any key is enough', [homeIds({ 'citron|st': true }), homeIds({ 'citron|': true }), homeIds({ spenat: true }), homeIds({ 'spenat|': true, 'citron|': false })].map((x) => [...x]), [['citron'], ['citron'], ['fryst:spenat'], ['spenat']]);
eq('goods: names are unique, most used first', [new Set([...goods().values()].map((g) => g.name)).size === goods().size, [...goods().values()].every((g, i, xs) => !i || g.n <= xs[i - 1].n), good('ostronsås').n, good('halloumi').n], [true, true, 1, 0]);
// Every key any box can put on a list belongs to a good, or a tick on Välj would miss the row.
const lostKeys = new Set<string>();
for (const kit of KITS) for (const pr of PROTEINS) for (const carb of CARBS) for (const veg of VEGS)
  for (const r of shopping([calcBox({ i: 0, id: '', kit, protein: pr, method: DEFAULT_METHOD(pr), carb, veg }, DEFAULT_PLAN, null)])) if (!goods().get(goodId(r))?.keys.includes(r.key)) lostKeys.add(r.key);
eq('goods: cover every row', [...lostKeys], []);
// Really adding the kit brings nothing the card didn't name. Not the protein: the boxes share those evenly.
const protGoods = new Set(PROTEINS.map((p) => goodId({ key: p.ingr, name: INGR[p.ingr].name })));
eq('to buy = what the kit adds', KITS.filter((k) => !DEFAULT_PLAN.kits.includes(k.id)).flatMap((k) => {
  const named = new Set(toBuy(kitBox.get(k.id)!.c, inBatch).map((g) => g.id));
  return [...idsOf({ ...DEFAULT_PLAN, kits: [...DEFAULT_PLAN.kits, k.id] })].filter((id) => !inBatch.has(id) && !named.has(id) && !protGoods.has(id)).map((id) => `${k.id}: ${id}`);
}), []);
const buyOrder = (have: Record<string, boolean>, P = IP) => leastToBuy(cardsOf({}, P), (x) => buyOf(x.kit.id, have).length);
const everything = Object.fromEntries([...goods().values()].flatMap((g) => g.keys.map((k) => [k, true])));
eq('least to buy: fewest, then cheapest', [rising(buyOrder({}).map((x) => [buyOf(x.kit.id).length, x.cost!.kr])), buyOrder({}).length, buyOrder(everything).map((x) => x.kit.id)], [true, KITS.length, cheapest(cardsOf({})).map((x) => x.kit.id)]);
const place = (have: Record<string, boolean>) => buyOrder(have).findIndex((x) => x.kit.id === 'krapow') < buyOrder(have).findIndex((x) => x.kit.id === 'sweetchili');
eq('least to buy: a tick can change the order', [place({}), place({ ostronsas: true, 'socker|krm': true, 'chili|st': true, 'basilika|': true })], [false, true]);
// Kortast lista counts what is left to buy, whichever unit was ticked.
const rowsOf = (have: Record<string, boolean>) => { const x = ideas(DEFAULT_PLAN, IP, [], have); return new Map(x.billig.map((y) => [y.id, y.rows])); };
const [rows0, rowsRis] = [rowsOf({}), rowsOf({ ris: true })];
eq('ideas: rows without what is at home', [base0.billig.every((x) => rows0.get(x.id) === x.rows), [...rowsRis].every(([id, n]) => {
  const p = planFor(DEFAULT_PLAN, base0.billig.find((x) => x.id === id)!.picks);
  return n === rows0.get(id)! - (idsOf(p).has('ris') ? 1 : 0);
}), [...rowsRis].some(([id, n]) => n < rows0.get(id)!), Math.max(...rowsOf(everything).values())], [true, true, true, 0]);
// Din batch and the bar: the idea's figure once it is used; complete boxes only.
for (const x of ANGLES.map((a) => base0[a][0])) { const p = planFor(DEFAULT_PLAN, x.picks); near(`batch price = idea ${x.id}`, perBox(resolveBoxes(p).map((b) => calcBox(b, p, targets(p.goal))), IP, [])!.kr, x.kr, 1e-9); }
const holed = (() => { const p: Plan = { ...DEFAULT_PLAN, overrides: { 'teriyaki:0': { protein: null } } }; return resolveBoxes(p).map((b) => calcBox(b, p, targets(p.goal))); })();
eq('batch price: an incomplete box does not count', [perBox(holed, IP, [])!.kr === perBox(holed.slice(1), IP, [])!.kr, perBox(holed.slice(0, 1), IP, []), perBox([], IP, [])], [true, null, null]);
eq('planFor', planFor(mineP, duo), { ...mineP, proteins: [{ id: 'linser', method: 'gryta' }, { id: 'kyckling', method: 'hel' }], kits: ['tikka', 'krapow'], kitProtein: { tikka: 'linser', krapow: 'kyckling' }, kitCarb: {}, kitVeg: {}, overrides: {} });
// Byt: next in rank, not a kit from the other cards, not one already shown; nothing left = null, the card starts over.
const mk = (id: string, ...kits: string[]) => ({ id, picks: kits.map((k) => ({ kit: byId(KITS, k), protein: PROTEINS[0] })) }) as unknown as Idea;
const deck = [mk('1', 'tikka', 'krapow'), mk('2', 'tikka', 'pesto'), mk('3', 'dahl', 'chili'), mk('4', 'bbq', 'dill')];
eq('nextIdea', [nextIdea(deck, [mk('x', 'pesto', 'keema')], new Set(['1']))?.id, nextIdea(deck, [mk('x', 'pesto', 'keema')], new Set(['1', '3', '4']))], ['3', null]);
eq('firstCards: a used kit is passed over, an empty angle has no card', Object.values(firstCards({ billig: deck, snabb: deck, kort: [deck[1]] })).map((x) => x?.id), ['1', '3', undefined]);
// Green is measured against the usual cheapest across chains: kyckling 80 vs Coop's 90 = 11 %, vs its own 110 = 27 %.
const dk = deals(FIX, fixLive).find((d) => d.id === 'kycklingfile')!;
near('vs usual cheapest', dk.vsShelf ?? 0, 1 - 80 / 90, 0.001);
near('vs ordinary', dk.vsOrd ?? 0, 1 - 80 / 110, 0.001);
// 100 kr/kg ÷ 231 g protein per kg × 100 g = 43,29 kr per 100 g protein.
near('kr per protein', krPerProtein('kycklingfile', 100), 43.29, 0.01);
// Matching: pet food and flavoured tomatoes out, 18 % coconut milk in, "Färsk" prefix ignored.
eq('match', [matches('notfars', 'Nötfärs Bitar i Gelé Kattmat Våt'), matches('notfars', 'Färsk nötfärs'), matches('krossade', 'Smaksatta krossade tomater'),
  matches('kokosmjolk', 'Kokosmjölk 18%'), matches('kokosmjolk', 'Kokosmjölk 7%')], [false, true, false, true, false]);
// Coop 2026-12-21: mayonnaise priced as gochujang, dressing as sriracha, beans in chili sauce as plain beans.
eq('match sauces, not what is made with them', [matches('gochujang', 'Gochujang Mayo'), matches('gochujang', 'Gochujang'), matches('sriracha', 'Dressing Sriracha'), matches('sriracha', 'Sriracha Sauce'),
  matches('kidney', 'Kidneybönor chili'), matches('kidney', 'Kidneybönor Röda')], [false, true, false, true, false, true]);
// Lidl puts the colour first ("Gul lök", "Röd paprika"), Willys last ("Lök Gul", "Paprika Röd Klass 1").
eq('match colour first', [matches('gullok', 'Gul lök'), matches('gullok', 'Lök Gul'), matches('gullok', 'Gul lök hackad'), matches('paprika', 'Röd paprika'), matches('paprika', 'Paprika Röd Klass 1'), matches('paprika', 'Röd paprikapulver')],
  [true, true, false, true, true, false]);
// The fetched file has the shape the app reads (every shelf price positive, every offer on a known ingredient).
for (const [chain, rows] of Object.entries(PRICES.shelf)) for (const [id, r] of Object.entries(rows)) if (!(id in INGR) || !(r!.krKg >= 3)) fails.push(`prices.json: dålig hyllrad ${chain} ${id}`);
// prices.ts skips a chain that fails, and a run where both did wrote an empty shelf that passed every check and went live:
// "pris saknas" on every dish. Red run instead: last week's prices stay. 83 of 84 had a price on 2026-12-21.
const priced = new Set(Object.values(PRICES.shelf).flatMap((rows) => Object.keys(rows))).size;
if (priced < 70) fails.push(`prices.json: bara ${priced} varor har ett vanligt pris, hämtningen misslyckades`);
for (const o of PRICES.offers) if (!PRICES.stores.some((st) => st.name === o.store)) fails.push(`prices.json: okänd butik ${o.store}`);
for (const o of PRICES.offers) if (!(o.ingr in INGR) || !(o.krKg > 0) || !/^\d{4}-\d\d-\d\d$/.test(o.until)) fails.push(`prices.json: dåligt erbjudande ${o.store} ${o.name}`);

// ---------- Mutation test 2026-11-04: boundaries and tie-breaks Stryker showed unchecked ----------
// Clock: paused clocks keep their ms, nudge on a paused clock never goes below zero.
eq('leftMs running/paused', [leftMs({ end: 100 }, 40), leftMs({ left: 5 }, 999)], [60, 5]);
eq('running', [running({ end: 1 }), running({ left: 1 })], [true, false]);
eq('nudge paused', [nudge({ left: 1000 }, 500, 0), nudge({ left: 1000 }, -2000, 0)], [{ left: 1500 }, { left: 0 }]);
// "Klart kl 18:00" asked at exactly 18:00 is now, not tomorrow; 17:00 asks for later today.
const at18 = new Date(2026, 8, 24, 18, 0).getTime();
eq('readyAt now is today', [readyAt('18:00', at18), readyAt('18:00', at18 - 60 * MIN)], [at18, at18]);
// Day word when the step is today but the reference (first step) was yesterday: 17:00 and later is "i kväll".
const day24 = (h: number, m = 0) => new Date(2026, 8, 24, h, m).getTime();
eq('i kväll from 17', [fmtAtStr(day24(17), day24(12), day24(-1)), fmtAtStr(day24(16, 59), day24(12), day24(-1))], ['i kväll 17:00', 'i dag 16:59']);

// Prices.
eq('chains', CHAINS, ['Willys', 'ICA', 'Coop', 'Lidl']);
// Lidl sells gurka per piece (9,90 kr/st 2026-11-24): 280 g each = 35,36 kr/kg; no piece weight, no price.
eq('piece price', [pieceKrKg('gurka', 9.9), pieceKrKg('ris', 9.9)], [35.36, NaN]);
eq('norm', [norm('Färska Svenska Kycklingfilé '), norm('Fryst lax'), norm('Kyckling färsk lårfilé')], ['kycklingfile', 'lax', 'kyckling farsk larfile']);
eq('offer valid on its last day', live(FIX, '2026-09-27').map((o) => o.ingr), ['broccoli', 'kycklingfile']);
eq('region filters offers, Lidl is national', [forRegion(reg, 'Stockholm').offers.map((o) => o.store), forRegion(reg, 'Stockholm').stores.map((s) => s.name)], [['S'], ['S', 'L']]);
eq('a regionless Coop is Umeå', forRegion({ ...FIX, stores: [{ chain: 'Coop', name: 'C' }] }, 'Umeå').stores.length, 1);
// Usual cheapest: Coop's 90 beats Willys' 100; a tie keeps the first chain; a chain missing from the file is skipped.
const partial = { ...FIX, shelf: { Coop: FIX.shelf.Coop } } as unknown as Prices;
eq('regular', [regular(FIX, 'kycklingfile'), regular(FIX, 'broccoli'), regular(partial, 'gochujang'), regular(FIX, 'kokosmjolk')],
  [{ krKg: 90, chain: 'Coop' }, { krKg: 30, chain: 'Willys' }, { krKg: 200, chain: 'Coop' }, null]);
const o80 = offer('kycklingfile', 'Willys', 'A', 80, '2026-09-27'), o95 = offer('kycklingfile', 'Willys', 'A', 95, '2026-09-27');
const kk = offer('kokosmjolk', 'ICA', 'I', 40, '2026-09-27');
eq('unit: offer only when cheaper than usual', [unit(FIX, 'kycklingfile', [o80])?.krKg, unit(FIX, 'kycklingfile', [o95])?.krKg, unit(FIX, 'kycklingfile', [kk])?.krKg,
  unit(FIX, 'kokosmjolk', [kk])?.chain, unit(FIX, 'kokosmjolk', [])], [80, 90, 90, 'ICA', null]);
eq('unit: an equal offer is not a deal', unit(FIX, 'kycklingfile', [offer('kycklingfile', 'Coop', 'C', 90, '2026-09-27')])?.offer, undefined);
const storeA = FIX.stores[0], storeB = FIX.stores[1], storeI = FIX.stores[3];
const o100 = offer('kycklingfile', 'Willys', 'A', 100, '2026-09-27');
eq('atStore: chain missing from the file', atStore(partial, storeA, 'kycklingfile', []), null);
eq('atStore', [atStore(FIX, storeA, 'kycklingfile', [o80])?.krKg, atStore(FIX, storeB, 'kycklingfile', [o80])?.krKg, atStore(FIX, storeA, 'kycklingfile', [o100])?.offer,
  atStore(FIX, storeI, 'kokosmjolk', [kk])?.krKg, atStore(FIX, storeI, 'kokosmjolk', [])], [80, 100, undefined, 40, null]);
// needs: grams and ml summed × n per box, pieces and unweighed items left out.
const fakeCalc = (parts: { ingr?: string; q: number; u: string }[]) => ({ parts }) as unknown as BoxCalc;
eq('needs', needs([{ c: fakeCalc([{ ingr: 'ris', q: 100, u: 'g' }, { ingr: 'soja', q: 10, u: 'ml' }, { ingr: 'lime', q: 1, u: 'st' }, { q: 5, u: 'g' }]), n: 2 },
  { c: fakeCalc([{ ingr: 'ris', q: 50, u: 'g' }]), n: 1 }]), [{ ingr: 'ris', g: 250 }, { ingr: 'soja', g: 20 }]);
// Basket: fewest gaps beats a cheaper store; an equal price keeps the first store; unsold items are named in missing.
// The cheaper Coop with a gap comes last, so a later cheaper store cannot win on price alone.
const gap: Prices = { ...FIX, stores: [{ chain: 'Willys', name: 'A' }, { chain: 'Willys', name: 'B' }, { chain: 'Coop', name: 'C' }],
  shelf: { ...FIX.shelf, Coop: shelfOf({ kycklingfile: 10 }) } };
const bk = basket([{ ingr: 'kycklingfile', g: 1000 }, { ingr: 'ris', g: 1000 }, { ingr: 'kokosmjolk', g: 400 }], gap, [])!;
eq('basket gaps first, tie keeps first', [bk.store.name, bk.kr, bk.elsewhere, bk.missing], ['A', 120, [], [INGR.kokosmjolk.name]]);
eq('basket gap priced elsewhere', basket([{ ingr: 'ris', g: 1000 }], { ...gap, stores: [gap.stores[2]] }, [])!.elsewhere, [INGR.ris.name]);
eq('no basket at a chain without ordinary prices', basket([{ ingr: 'ris', g: 1000 }], { ...FIX, stores: [FIX.stores[3]] }, []), null);
// Pantry: rows not in INGR or with no price anywhere are skipped, a missing store price falls back to the usual cheapest.
const pRows = [
  { key: 'gochujang', need: 100, cat: 'skafferi', role: 'kit', packs: [] },
  { key: 'kokosmjolk', need: 400, cat: 'skafferi', role: 'kit', packs: [] },
  { key: 'Lime|st', need: 1, cat: 'skafferi', role: 'topp', packs: [] },
  { key: 'soja', need: 100, cat: 'skafferi', role: 'protein', packs: [] },
  { key: 'teriyaki', need: 100, cat: 'kylvara', role: 'kit', packs: [] },
  { key: 'olja', need: 100, cat: 'skafferi', role: 'carb', packs: [] },
] as unknown as ShopRow[];
eq('pantry fallback and skips', pantryCost(pRows, FIX, [], storeA), { kr: 20, n: 1 });
// "Har hemma" (2026-12-03): a row marked as at home is not lacking, so it leaves the sum and the count.
eq('pantry without what is at home', [pantryCost(rows, FIX, fixLive, one.store, { [rows.find((r) => r.cat === 'skafferi' && r.role !== 'protein' && r.role !== 'carb' && r.key in INGR)!.key]: true }).n,
  pantryCost(rows, FIX, fixLive, one.store, Object.fromEntries(rows.map((r) => [r.key, true]))), pantryCost(rows, FIX, fixLive, one.store, { nope: true })], [1, { kr: 0, n: 0 }, { kr: 25.8, n: 2 }]);
const dNo = deals(FIX, [kk])[0];
eq('deal without usual or ordinary price', [dNo.vsShelf, dNo.vsOrd], [undefined, undefined]);

// Prep.
eq('noun', [noun('Riven ingefära'), noun('Vitlöksklyftor, pressade'), noun('Gullök'), noun('Rödlök')], ['ingefära', 'vitlök', 'gul lök', 'rödlök']);
eq('job label ends with the noun', kitJobs(byId(KITS, 'keema')).every((j) => j.label.endsWith(' ' + j.key) && j.label.length > j.key.length + 1), true);
eq('protein job labels', [protPrep(kyc).job?.label, protPrep(byId(PROTEINS, 'lax')).job?.label], ['Skiva kyckling efter', 'Skär i portionsbitar (lax)']);
// No knife and not whole: no job (kikärtor rinse, linser in a sieve). Only kyckling counts whole in sous vide.
eq('no-knife prep is free', [protPrep(byId(PROTEINS, 'kikartor')).job, protPrep(byId(PROTEINS, 'linser')).job], [undefined, undefined]);
const svOnly = { ...byId(PROTEINS, 'lax'), id: 'x', methods: { sousvide: { ...byId(PROTEINS, 'lax').methods.sousvide!, prep: 'Salta' } } } as Protein;
eq('sous vide whole only for kyckling', protPrep(svOnly).job, undefined);
eq('cost: two bases two pots, empty is zero', [cost([{ kit: byId(KITS, 'teriyaki'), protein: kyc }, { kit: byId(KITS, 'keema'), protein: kyc }]).pots, cost([])],
  [2, { jobs: [], knife: 0, ingr: 0, pots: 0 }]);
// Near zero: one row per kit, its cheapest protein (same count as cost()), cheapest first, ties by name.
const easy = nearZero();
eq('nearZero one per kit', easy.map((e) => e.kit.id).sort(), KITS.map((k) => k.id).sort());
for (const e of easy) {
  const best = Math.min(...e.kit.protein.map((id) => cost([{ kit: e.kit, protein: byId(PROTEINS, id) }]).knife));
  // A tie keeps the first protein listed for the kit.
  const first = e.kit.protein.find((id) => cost([{ kit: e.kit, protein: byId(PROTEINS, id) }]).knife === best);
  if (e.protein.id !== first) fails.push(`nearZero ${e.kit.id}: ${e.protein.id}, want first cheapest ${first}`);
  if (e.cost !== best || e.jobs.reduce((s, j) => s + j.w, 0) !== e.cost || cost([{ kit: e.kit, protein: e.protein }]).knife !== best || protPrep(e.protein).m !== e.m) fails.push(`nearZero ${e.kit.id}: cost ${e.cost}, best ${best}`);
}
for (let i = 1; i < easy.length; i++) {
  const a = easy[i - 1], b = easy[i];
  if (a.cost > b.cost || (a.cost === b.cost && a.kit.name.localeCompare(b.kit.name, 'sv') > 0)) fails.push(`nearZero order: ${a.kit.id} before ${b.kit.id}`);
}
// Tree: branches biggest first, every node's n is its kits plus its branches' kits.
const walk = (n: PNode): void => {
  for (let i = 1; i < n.kids.length; i++) if (n.kids[i - 1].n < n.kids[i].n) fails.push(`prep tree ${n.id}: branches out of order`);
  if (n.n !== n.kits.length + n.kids.reduce((s, k) => s + k.n, 0)) fails.push(`prep tree ${n.id}: n ${n.n}`);
  n.kids.forEach(walk);
};
for (const p of PROTEINS) walk(prepTree(p));
// Greedy split: the first branch opens on the job most of the remaining kits still need; sibling ids are unique (React keys).
const greedy = (n: PNode, done: ReadonlySet<string>): void => {
  const d = new Set([...done, ...n.jobs.map((j) => j.key)]);
  const count = new Map<string, number>();
  for (const k of leaves(n).filter((id) => !n.kits.some((x) => x.id === id)).map((id) => byId(KITS, id)))
    for (const key of new Set(kitJobs(k).map((j) => j.key).filter((x) => !d.has(x)))) count.set(key, (count.get(key) ?? 0) + 1);
  if (count.size && n.kids[0]?.n !== Math.max(...count.values())) fails.push(`prep tree ${n.id}: first branch ${n.kids[0]?.n}, top job ${Math.max(...count.values())}`);
  if (new Set(n.kids.map((x) => x.id)).size !== n.kids.length) fails.push(`prep tree ${n.id}: duplicate branch ids`);
  n.kids.forEach((x) => greedy(x, d));
};
for (const p of PROTEINS) greedy(prepTree(p), new Set());
// Ingredients: a second protein is one more; "Torkad oregano" (moussaka) is chili's "Oregano", so moussaka adds kanel and feta only.
const ci = (...xs: [string, string][]) => cost(xs.map(([k, p]) => ({ kit: byId(KITS, k), protein: byId(PROTEINS, p) }))).ingr;
eq('cost ingr: protein and torkad', [ci(['teriyaki', 'kyckling'], ['teriyaki', 'lax']) - ci(['teriyaki', 'kyckling']), ci(['chili', 'notfars'], ['moussaka', 'notfars']) - ci(['chili', 'notfars'])], [1, 2]);
eq('noun strips only a leading word and a trailing klyfta', [noun('Chili färsk röd'), noun('Vitlöksklyftor hela')], ['chili färsk röd', 'vitlöksklyftor hela']);

// Goals: Mifflin-St Jeor in advanced mode. 80 kg, 180 cm, 30 år, PAL 1,5, bulk (+400), 3 lådor/dag = 20 % per låda.
// Man: (800 + 1125 - 150 + 5) × 1,5 + 400 = 3070 -> 614 -> 610 kcal; 80 × 2,0 × 0,2 = 32 g. Kvinna: -161 -> 2821 -> 560.
const adv = { ...DEFAULT_PLAN.goal, mode: 'advanced' as const, kind: 'bulk' as const, weight: 80, height: 180, age: 30, activity: 1.5, perDay: 3 };
const tm = targets(adv)!, tk = targets({ ...adv, sex: 'k' })!;
eq('advanced targets', [tm.dailyKcal, tm.kcal, tm.protein, tk.dailyKcal, tk.kcal], [3070, 610, 32, 2821, 560]);
eq('simple ignores boxes per day', targets({ ...DEFAULT_PLAN.goal, mode: 'simple', kind: 'bulk', weight: 80, perDay: 3 })!.kcal, 910);
eq('overrides and off', [targets({ ...adv, kcalBox: 700, proteinBox: 50 }), targets({ ...adv, mode: 'off' })], [{ dailyKcal: 3070, dailyProtein: 160, kcal: 700, protein: 50 }, null]);
eq('box share', [boxShare(0), boxShare(1), boxShare(2), boxShare(4)], [0.35, 0.35, 0.3, 0.15]);

// Packs: equal total keeps fewer packs whichever size is listed first; nothing to buy -> none.
eq('packs tie, big first', pickPacks(1000, [1000, 500]), [{ size: 1000, n: 1 }]);
eq('packs none', [pickPacks(-5, [500]), pickPacks(100, [])], [[], []]);

// Formatting boundaries.
eq('fmtQty', [fmtQty(1000, 'g'), fmtQty(21, 'g'), fmtQty(0.2, 'g'), fmtQty(100, 'ml'), fmtQty(99, 'ml'), fmtQty(5, 'krm'), fmtQty(4, 'krm'), fmtQty(3, 'tsk'),
  fmtQty(1.2, 'st'), fmtQty(2, ''), fmtQty(1.2, 'msk')], ['1 kg', '20 g', '1 g', '1 dl', '100 ml', '1 tsk', '4 krm', '1 msk', '1,5 st', 'efter smak', '1 msk']);
eq('fmtMin', [fmtMin(119), fmtMin(120), fmtMin(150)], ['119 min', '2 h', '2,5 h']);
eq('fmtPacks', fmtPacks([{ size: 500, n: 2 }, { size: 1000, n: 1 }]), '2 × 500 g + 1 × 1 kg');
// Spoons merge across units: every kit at once had Timjan, Oregano, Spiskummin and five more twice (tsk and krm rows).
const allKits = { ...DEFAULT_PLAN, boxes: 40, kits: KITS.map((k) => k.id) };
const spoonRows = shopping(resolveBoxes(allKits).map((b) => calcBox(b, allKits, null)).filter((c) => !c.missing.length)).filter((r) => r.u && r.u !== 'g' && r.u !== 'ml');
eq('spoon rows unique by name', spoonRows.map((r) => r.name).filter((n, i, a) => a.indexOf(n) !== i), []);
// One thing under two names was two rows: "Torkad oregano" and "Oregano", "Vitlöksklyfta" and "Vitlöksklyftor", three basilikas.
const allRows = shopping(resolveBoxes(allKits).map((b) => calcBox(b, allKits, null)).filter((c) => !c.missing.length));
eq('one row per thing and unit', allRows.map((r) => `${kind(r.name)}|${r.u}`).filter((n, i, a) => a.indexOf(n) !== i), []);
eq('merged rows use the shortest name', ['Oregano', 'Vitlöksklyfta', 'Basilika'].every((n) => allRows.some((r) => r.name === n)), true);
// Chiliflakes was "2 krm" (mix) and "efter smak" (topping) on two rows; the same for Citron and Rödlök.
eq('efter smak joins the measured row', ['chiliflakes', 'citron', 'rödlök'].map((k) => allRows.filter((r) => kind(r.name) === k).map(fmtNeed)), [['2 krm + efter smak'], ['0,5 st + efter smak'], ['1,5 tsk + efter smak']]);
eq('fmtPacks ml', fmtPacks([{ size: 400, n: 1 }, { size: 250, n: 2 }], 'ml'), '1 × 4 dl + 2 × 2,5 dl');
const stp = (track: Step['track'], dur: number) => ({ id: '', track, t: 0, dur, title: '', details: '' });
eq('isLong', [isLong(stp('sousvide', 120)), isLong(stp('form', 119)), isLong(stp('ugn', 300))], [true, false, false]);
// Shopping: oil is not a shopping row, unweighed items are keyed by kind (prep.ts) and unit, cooked weight is summed.
// One bottle, one row: soja by weight (asian base), by tsk (currymango) and by msk add up in grams.
// "Efter smak" of a weighed product joins it, but fresh spinach is not the frozen bag.
eq('one row per product', allRows.map((r) => kind(r.name)).filter((n, i, a) => a.indexOf(n) !== i), ['spenat']);
const soja = (kits: string[]) => shopping(resolveBoxes({ ...DEFAULT_PLAN, boxes: 1, kits }).map((b) => calcBox(b, { ...DEFAULT_PLAN, boxes: 1, kits }, null))).filter((r) => /soja/i.test(r.name)).map((r) => [r.key, r.need, r.u]);
eq('soja tsk and msk as grams', [soja(['filips-currymango']), soja(['teriyaki'])[0][0]], [[['soja', 5, 'g']], 'soja']);
// What the cooking gives (karré's juices, pasta water) is used but never bought; a renamed item would slip back on the list.
eq('homemade is not shopped', [HOMEMADE.filter((n) => allRows.some((r) => r.name === n)), HOMEMADE.filter((n) => !KITS.some((k) => k.mix.some((x) => x.name === n)))], [[], []]);
const shop = shopping(calcs);
const row = (k: string) => shop.find((r) => r.key === k);
eq('shopping rows', [shop.some((r) => r.role === 'olja'), [row('kycklingfile')?.need, row('kycklingfile')?.cooked, row('kycklingfile')?.packs],
  [row('vitlök|st')?.need, row('vitlök|st')?.cooked, row('vitlök|st')?.packs]], [false, [700, 520, [{ size: 900, n: 1 }]], [3, undefined, []]]);
// Spare protein: 8 boxes, 4 × 175 g each, 900 g and 1000 g bought -> 1 more box of each. 3 boxes: kyckling 2 × 175 in a
// 500 g pack leaves 150 g, less than a box, so only nötfärs (1 × 175, 325 g over) is listed; 4 boxes list none.
const spareAt = (n: number) => { const p = { ...DEFAULT_PLAN, boxes: n }; return spare(resolveBoxes(p).map((b) => calcBox(b, p, null))).map((x) => [x.name, x.extra]); };
eq('spare', [spareAt(8), spareAt(3), spareAt(4)], [[['Kycklingfilé', 1], ['Nötfärs 10 %', 1]], [['Nötfärs 10 %', 1]], []]);
eq('partMacro only for weighed parts', [partMacro({ role: 'kit', ingr: 'ris', name: '', q: 100, u: 'st' }), partMacro({ role: 'kit', ingr: 'soja', name: '', q: 100, u: 'ml' }) !== null], [null, true]);
const vg = (id: string) => byId(VEGS, id);
eq('vegRoasted', [vegRoasted(vg('broccoli'), 'rostade'), vegRoasted(vg('broccoli'), 'frysta'), vegRoasted(vg('aubergine'), 'frysta'), vegRoasted(vg('wokmix'), 'rostade')], [true, false, true, false]);
eq('missing slots', missing({ i: 0, id: '', kit: byId(KITS, 'teriyaki'), protein: kyc }), ['carb', 'veg']);

// Schedule warnings. 6 boxes fill exactly 3 trays and do not warn; the default 8 need 4 and do. 4 proteins and 4 kits warn
// about both, 3 and 3 do not.
const six: Plan = { ...DEFAULT_PLAN, boxes: 6 };
const sixS = schedule(resolveBoxes(six).map((b) => calcBox(b, six, null)), six);
const dfltS = schedule(calcs, DEFAULT_PLAN);
eq('trays at the limit', [sixS.trays, sixS.warnings, dfltS.trays, dfltS.warnings], [3, [], 4, ['4 plåtar ryms inte på en gång. Kör två omgångar eller flytta ett protein till sous vide.']]);
const busy: Plan = { ...DEFAULT_PLAN, proteins: [...DEFAULT_PLAN.proteins, { id: 'lax', method: 'ugn' }, { id: 'halloumi', method: 'ugn' }], kits: [...DEFAULT_PLAN.kits, 'pesto'] };
const busyW = schedule(resolveBoxes(busy).map((b) => calcBox(b, busy, null)), busy).warnings;
eq('4 proteins and 4 kits warn', ['Fler än 3 proteiner gör schemat rörigt.', 'Fler än 3 smakkit: fler kastruller samtidigt.'].map((w) => busyW.includes(w)), [true, true]);
const three: Plan = { ...DEFAULT_PLAN, proteins: [...DEFAULT_PLAN.proteins, { id: 'lax', method: 'ugn' }] };
eq('3 proteins and 3 kits do not warn', schedule(resolveBoxes(three).map((b) => calcBox(b, three, null)), three).warnings.filter((w) => w.startsWith('Fler än')), []);

// ---------- Mutation test 2026-11-24: calc.ts paths Stryker showed unchecked ----------
eq('default plan', [DEFAULT_PLAN.proteins, DEFAULT_PLAN.region], [[{ id: 'kyckling', method: 'ugn' }, { id: 'notfars', method: 'ugn' }], 'Umeå']);
const ids = (p: Plan) => resolveBoxes(p).map((b) => `${b.id}:${b.protein?.id ?? '-'}:${b.method ?? '-'}`);
// No kits yet: the boxes still exist (id "-:n") and get proteins 2/1.
eq('boxes without kits', ids({ ...DEFAULT_PLAN, kits: [], boxes: 3 }), ['-:0:kyckling:ugn', '-:1:kyckling:ugn', '-:2:notfars:ugn']);
eq('pin to an unknown protein is ignored', ids({ ...DEFAULT_PLAN, kitProtein: { teriyaki: 'bogus' } }), ids(DEFAULT_PLAN));
// Every ticked protein pinned: dill (lax, kyckling) takes kyckling's last share, then the pinned protein with most left fills in.
eq('all proteins pinned', ids({ ...DEFAULT_PLAN, boxes: 6, kits: ['teriyaki', 'grekisk', 'dill'], kitProtein: { teriyaki: 'kyckling', grekisk: 'notfars' } }),
  ['teriyaki:0:kyckling:ugn', 'teriyaki:1:kyckling:ugn', 'grekisk:0:notfars:ugn', 'grekisk:1:notfars:ugn', 'dill:0:kyckling:ugn', 'dill:1:notfars:ugn']);
eq('a method the protein lacks falls back to its default', ids({ ...DEFAULT_PLAN, boxes: 2, proteins: [{ id: 'notfars', method: 'sousvide' }] }), ['teriyaki:0:notfars:ugn', 'grekisk:0:notfars:ugn']);
eq('veg override', resolveBoxes({ ...DEFAULT_PLAN, overrides: { 'teriyaki:0': { veg: 'spenat' } } })[0].veg?.id, 'spenat');
// Parts of one box in order, oil after each roasted part (rice is on the stove, so none after it).
eq('box parts', c.parts.map((x) => `${x.role}:${x.name}`), ['protein:Kyckling', 'olja:Olja', 'carb:Ris', 'veg:Broccoli', 'olja:Olja', 'bas:Japansk soja', 'bas:Riven ingefära',
  'bas:Vitlöksklyfta', 'kit:Teriyakisås', 'kit:Edamame', 'topp:Sesamfrön', 'topp:Salladslök']);
// Half-filled boxes with a goal: sous vide gets no tray oil, the solver runs on what is there.
const goal700 = { kcal: 700, protein: 50, dailyKcal: 0, dailyProtein: 0 };
eq('only a sous vide protein', calcBox({ i: 0, id: '', protein: kyc, method: 'sousvide' }, DEFAULT_PLAN, goal700).parts.map((x) => [x.role, x.q]), [['protein', 215]]);
eq('only a carb', calcBox({ i: 0, id: '', carb: byId(CARBS, 'ris') }, DEFAULT_PLAN, goal700).parts.map((x) => [x.role, x.q]), [['carb', 180]]);
// Only grams and ml count: 10 ml soja counts, 100 "tsk" of rice does not.
const synth = { ...byId(KITS, 'teriyaki'), base: undefined, mix: [{ name: 'S', ingr: 'soja', q: 10, u: 'ml' }, { name: 'R', ingr: 'ris', q: 100, u: 'tsk' }], top: [] } as unknown as Box['kit'];
const sm = calcBox({ i: 0, id: '', kit: synth }, DEFAULT_PLAN, null);
eq('kit-only box', [sm.parts.map((x) => x.role), sm.m[0]], [['kit', 'kit'], INGR.soja.n[0] / 10]);
eq('veg without an oven time is never roasted', vegRoasted({ ...vg('broccoli'), oven: undefined }, 'rostade'), false);
// Packs: two of one size; a tie on total and count keeps the first found (bigger size first).
eq('packs', [pickPacks(1000, [500]), pickPacks(1000, [600, 400, 500])], [[{ size: 500, n: 2 }], [{ size: 600, n: 1 }, { size: 400, n: 1 }]]);
// Shopping: ml counts by ingredient, pieces by name and unit; cooked weight only sums where it exists (roasted + frozen broccoli).
const shopFake = shopping([{ box: {}, parts: [{ role: 'kit', ingr: 'soja', name: 'Soja', q: 10, u: 'ml' }, { role: 'kit', ingr: 'ris', name: 'Ris x', q: 2, u: 'st' },
  { role: 'topp', name: 'Lime', q: 1, u: 'st' }, { role: 'veg', ingr: 'broccoli', name: 'Broccoli', q: 140, u: 'g', cooked: 100 },
  { role: 'veg', ingr: 'broccoli', name: 'Broccoli (fryst)', q: 140, u: 'g' }] } as unknown as BoxCalc]);
eq('shopping keys', shopFake.map((r) => [r.key, r.cat, r.need, r.cooked]), [['soja', 'skafferi', 10, undefined], ['ris x|st', 'skafferi', 2, undefined], ['lime|st', 'skafferi', 1, undefined], ['broccoli', 'grönt', 280, 100]]);
eq('shopping: no cooked key without a cooked part', 'cooked' in shopFake[0] && shopFake[0].cooked !== undefined, false);
// Recipes skip unfinished boxes (a kit with nothing else).
const emptyBox = calcBox({ i: 2, id: '' }, DEFAULT_PLAN, null);
eq('recipes skip incomplete', recipes([c, calcBox({ i: 1, id: '', kit: byId(KITS, 'teriyaki') }, DEFAULT_PLAN, null), emptyBox]).map((r) => [r.name, r.n]), [['Teriyaki med kyckling', 1]]);
eq('recipe rows without a note have no sub', recipes([c]).find(() => true)?.rows.find((x) => x.name === 'Teriyakisås')?.sub, undefined);
eq('no base for an empty box', baseBatches([emptyBox]), []);
// Schedule branches the golden plans do not reach. Two kits chop the same onion two ways; a krämig base split between a sauce kit
// and one without takes the longer 10 min; kryddbönor (rub, no twist) has no sub line; 20 potato boxes need 4 trays for the carbs
// alone; karré in the form is not sous vide; a batch with no frozen veg says nothing about frozen veg.
const sch2 = (p: Plan) => schedule(resolveBoxes(p).map((b) => calcBox(b, p, null)), p);
eq('one job, two ways', sch2({ ...DEFAULT_PLAN, kits: ['chili', 'filips-burger'] }).steps.find((s) => s.id === 'prep')?.rows?.find((r) => r.name === 'Gul lök')?.note, 'Finhacka, hacka');
eq('split with one sauce kit', sch2({ ...DEFAULT_PLAN, kits: ['toscansk', 'filips-marryme'] }).steps.find((s) => s.id === 'split-kram')?.dur, 10);
eq('kit without twist', sch2({ ...DEFAULT_PLAN, kits: ['kryddbonor'] }).steps.find((s) => s.id === 'split-rub')?.rows?.[0].sub, undefined);
eq('carb trays', sch2({ ...DEFAULT_PLAN, boxes: 20, kits: ['grekisk'], kitVeg: { grekisk: 'wokmix' }, proteins: [{ id: 'kyckling', method: 'sousvide' }] }).trays, 4); // 20 × 225 g potatis = 4,5 kg
eq('form is not sous vide', sch2(k6).warnings.some((w) => w.startsWith('Flera')), false);
eq('no frozen veg line', sch.steps.find((s) => s.id === 'portion')?.details, 'Låt allt svalna först. Toppings i separata burkar.');


// Nothing in the oven (karré in the form, ris, frozen majs): the schedule ended at the oven's 0 min, so the boxes were packed at
// minute 5 while the rice took 15, and it still said to heat the oven and take everything out. Now rice 0-15, season 15-20, then portion.
const noOven = sch2({ ...DEFAULT_PLAN, kits: ['carnitas'], proteins: [{ id: 'flaskkarre', method: 'form' }] }).steps;
eq('no oven: portion after the rice', [noOven.find((s) => s.id === 'mix')?.t, noOven.find((s) => s.id === 'portion')?.t, noOven.some((s) => s.id === 'out'), noOven.find((s) => s.id === 'prep')?.details, noOven.find((s) => s.id === 'form-up')?.title], [15, 20, false, '', 'Ta ut formen']);
// Every kit with every protein, method, carb and veg mode: nothing is still cooking when the boxes are packed.
const late: string[] = [], blank: string[] = [], bare: string[] = [];
for (const k of KITS) for (const id of k.protein) for (const method of Object.keys(byId(PROTEINS, id).methods) as Plan['proteins'][number]['method'][]) for (const cb of CARBS) for (const vegMode of ['rostade', 'frysta'] as const) {
  const st = sch2({ ...DEFAULT_PLAN, boxes: 1, kits: [k.id], proteins: [{ id, method }], kitCarb: { [k.id]: cb.id }, vegMode }).steps;
  if (st.some((s) => !s.details && !s.rows)) blank.push(`${k.id} ${id} ${method} ${cb.id} ${vegMode}`);
  // Rice, pasta and färs were cooked with no step saying how much.
  const said = JSON.stringify(st.filter((s) => s.track !== 'klar'));
  if (!said.includes(`${cb.raw} g`) || (method !== 'form' && method !== 'sousvide' && !said.includes(`${byId(PROTEINS, id).raw} g`))) bare.push(`${k.id} ${id} ${method} ${cb.id} ${vegMode}`);
  const at = st.find((s) => s.id === 'portion')!.t;
  const s = st.find((x) => x.track !== 'klar' && x.t + x.dur > at);
  if (s) late.push(`${k.id} ${id} ${method} ${cb.id} ${vegMode}: ${s.id} ends after ${at}`);
}
eq('packed before everything is cooked', [late.length, late[0]], [0, undefined]);
eq('food cooked without an amount', [bare.length, bare[0]], [0, undefined]);
eq('steps with nothing in them', [blank.length, blank[0]], [0, undefined]);

// Kits with neither base nor sauce were never seasoned: default plan, Grekisk citron ×3 and Tex-mex ×2, at minute 40
// with the asia split, so the total stays 90. And every kit that has a mix is named in the step that adds it.
const mixStep = sch.steps.find((s) => s.id === 'mix');
eq('mix step', [sch.total, mixStep?.t, mixStep?.dur, mixStep?.title, mixStep?.rows?.map((r) => [r.name, r.right, r.sub])],
  [90, 40, 5, 'Smaksätt Grekisk citron och Tex-mex', [['Grekisk citron', '×3', '+ citronsaft 3 msk, olivolja 15 g, torkad oregano 1,5 tsk, vitlöksklyfta 1,5 st'], ['Tex-mex', '×2', '+ salsa 100 g, svarta bönor 120 g, majs 80 g, tacokrydda 14 g']]]);
const mixOnly = (kits: string[]) => sch2({ ...DEFAULT_PLAN, kits });
eq('mix titles', [['texmex'], ['texmex', 'grekisk', 'pesto']].map((k) => mixOnly(k).steps.find((s) => s.id === 'mix')?.title), ['Smaksätt Tex-mex', 'Smaksätt 3 rätter']);
eq('mix takes 5 min', ['out', 'mix', 'portion'].map((id) => mixOnly(['texmex']).steps.find((s) => s.id === id)?.t), [20, 25, 30]); // färs and paprika take 20 min in the oven
eq('every mix is added in some step', KITS.filter((k) => k.mix.length && !mixOnly([k.id]).steps.some((s) => (s.id === 'mix' || s.id === 'sauce' || s.id.startsWith('split-')) && s.rows?.some((r) => r.name === k.name))).map((k) => k.id), []);

// Step by step (walk.ts). a and b timed, c not. Started and ticked steps are passed over; a step asked for wins; an id the plan no
// longer has falls back; with only clocks left, the one that ends first (paused ones by what is left).
const W = ['a', 'b', 'c'].map((id, i) => ({ id, t: i * 10 })) as Step[];
const at0 = (m: Parameters<typeof nextStep>[1], id: string | null = null) => shownStep(W, m, id, 0)?.id;
const m1 = { done: { a: true }, clocks: { b: { end: 9 } } };
eq('walk steps', [at0({ done: {}, clocks: {} }), at0(m1), at0(m1, 'a'), at0(m1, 'gone'), at0({ done: { c: true }, clocks: { a: { end: 9 }, b: { left: 5 } } }), at0({ done: { a: true, b: true, c: true }, clocks: { a: { end: 9 } } })],
  ['a', 'c', 'a', 'c', 'b', undefined]);
eq('walk after', [stepAfter(W, { done: {}, clocks: {} }, 'a')?.id, stepAfter(W, { done: {}, clocks: {} }, 'b')?.id, stepAfter(W, m1, 'c')?.id], ['b', 'a', undefined]);
eq('walk due', [dueIn(60000, 0, true), dueIn(60000, 0, false), dueIn(30000, 0, true), dueIn(30001, 0, true), dueIn(5, 60000, true)], [60000, 0, 0, 30001, 0]);

// Golden schedule (2026-11-24): two plans that between them use every method, every base, a sauce kit, stove, oven and
// frozen veg, rendered as text and compared with scripts/check-schedule.txt. Read through by hand when written: the steps,
// times, amounts and wording are what the app shows. After a deliberate change: `node scripts/check.ts --golden`, then read the diff.
const richA: Plan = { ...DEFAULT_PLAN, boxes: 10, vegMode: 'frysta', kits: ['chili', 'toscansk', 'filips-kebab', 'dill', 'teriyaki'],
  proteins: [{ id: 'flaskkarre', method: 'form' }, { id: 'lax', method: 'sousvide' }, { id: 'linser', method: 'gryta' }, { id: 'notfars', method: 'panna' }, { id: 'kyckling', method: 'sousvide' }],
  kitProtein: { chili: 'linser', toscansk: 'flaskkarre', 'filips-kebab': 'notfars', dill: 'lax', teriyaki: 'kyckling' },
  kitCarb: { chili: 'pasta', dill: 'potatis', toscansk: 'mos', teriyaki: 'ris' }, kitVeg: { chili: 'spenat', toscansk: 'champinjoner', teriyaki: 'broccoli', dill: 'haricots' } };
const richB: Plan = { ...DEFAULT_PLAN, boxes: 6, kits: ['keema', 'chili', 'shawarma'],
  proteins: [{ id: 'kyckling', method: 'hel' }, { id: 'flaskkarre', method: 'sousvide' }, { id: 'halloumi', method: 'ugn' }],
  kitProtein: { keema: 'kyckling', chili: 'flaskkarre', shawarma: 'halloumi' },
  kitCarb: { keema: 'couscous', chili: 'sotpotatis', shawarma: 'potatis' }, kitVeg: { keema: 'vitkal', chili: 'broccoli', shawarma: 'wokmix' } };
const render = (p: Plan) => {
  const cs = resolveBoxes(p).map((b) => calcBox(b, p, null));
  const s = schedule(cs, p);
  const rows = (rs?: { name: string; right: string; sub?: string; note?: string }[]) => (rs ?? []).map((r) => `   ${r.name}=${r.right}${r.sub ? ` [${r.sub}]` : ''}${r.note ? ` {${r.note}}` : ''}`);
  return [JSON.stringify({ trays: s.trays, total: s.total, warnings: s.warnings }),
    ...s.steps.flatMap((x) => [`${x.id} ${x.track} ${x.t}+${x.dur} ${x.temp ?? ''} | ${x.title} | ${x.what ?? '-'} | ${x.details}`, ...rows(x.rows)]),
    ...recipes(cs).flatMap((r) => [`recept ${r.name} ×${r.n} hue ${r.hue}`, ...rows(r.rows)])];
};
const golden = ['# A', ...render(richA), '# B', ...render(richB)];
const gfile = new URL('./check-schedule.txt', import.meta.url);
if (process.argv.includes('--golden')) writeFileSync(gfile, golden.join('\n') + '\n');
const want = readFileSync(gfile, 'utf8').replace(/\r/g, '').trimEnd().split('\n');
const gi = golden.findIndex((l, i) => l !== want[i]);
if (gi >= 0 || want.length !== golden.length) fails.push(`golden schedule, line ${gi + 1}: got ${JSON.stringify(golden[gi])}, want ${JSON.stringify(want[gi])}`);

// ---------- Actions and store (2026-11-24): the buttons' plan changes, run against an in-memory localStorage ----------
// The store reads window/localStorage and haptic() reads navigator.vibrate, so stub them before the first import.
const mem = new Map<string, string>();
const buzz: number[] = [];
Object.assign(globalThis, {
  window: globalThis,
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } },
});
Object.defineProperty(navigator, 'vibrate', { value: (ms: number) => buzz.push(ms) > 0, configurable: true });
const PKEY = 'bulk:plan:v2', CKEY = 'bulk:cook:v1';
// A v1 plan saved before stable ids migrates on first load; a broken cook entry keeps the defaults.
mem.set(PKEY, JSON.stringify({ ...DEFAULT_PLAN, v: 1, overrides: { 3: { carb: 'pasta' } } }));
mem.set(CKEY, '{');
const S = await import('../src/lib/store.ts');
const A = await import('../src/lib/actions.ts');
const P = () => S.planStore.get();
eq('store: v1 migrates on load', [P().v, P().overrides], [2, { 'grekisk:0': { carb: 'pasta' } }]);
eq('store: bad JSON keeps defaults', S.cookStore.get() === S.cookStore.initial, true);
// Storage is read once: a later change does not leak in by itself...
mem.set(PKEY, JSON.stringify({ ...DEFAULT_PLAN, boxes: 12 }));
eq('store: read once', P().boxes, 8);
// ...until the storage event (another tab or the PWA saved): then it reloads and re-renders; other keys are ignored.
let heard = 0;
const off = S.planStore.subscribe(() => heard++);
S.planStore.onStorage({ key: 'other' } as StorageEvent);
S.planStore.onStorage({ key: PKEY } as StorageEvent);
off();
eq('store: other tab saved', [P().boxes, heard], [12, 1]);
mem.set(PKEY, JSON.stringify({ ...DEFAULT_PLAN, boxes: 8 })); S.planStore.onStorage({ key: PKEY } as StorageEvent);
let pings = 0;
const unsub = S.planStore.subscribe(() => pings++);
A.setBoxes(0); const lo = P().boxes;
A.setBoxes(99); const hi = [P().boxes, JSON.parse(mem.get(PKEY)!).boxes];
unsub(); A.setBoxes(8);
eq('setBoxes clamps 1..40, persists, notifies until unsubscribed', [lo, hi, pings], [1, [40, 40], 2]);
// Structural changes prune overrides of boxes that are gone: 6 boxes = 2/2/2, grekisk:2 goes, grekisk:0 stays.
S.setPlan((p) => ({ ...p, overrides: { 'grekisk:0': { carb: 'pasta' }, 'grekisk:2': { carb: 'ris' } } }));
A.setBoxes(6);
eq('structural prunes gone boxes', Object.keys(P().overrides), ['grekisk:0']);
A.toggleKit('chili'); const withChili = P().kits;
A.toggleKit('teriyaki');
eq('toggleKit adds at the end, removes', [withChili, P().kits], [['teriyaki', 'grekisk', 'texmex', 'chili'], ['grekisk', 'texmex', 'chili']]);
// Pinning a protein not in step 2 ticks it with its default method; pinning one already there keeps its method.
A.setMethod('kyckling', 'sousvide');
A.setKitProtein('chili', 'flaskkarre');
A.setKitProtein('grekisk', 'kyckling');
eq('setKitProtein ticks the protein once', [P().proteins, P().kitProtein],
  [[{ id: 'kyckling', method: 'sousvide' }, { id: 'notfars', method: 'ugn' }, { id: 'flaskkarre', method: 'form' }], { chili: 'flaskkarre', grekisk: 'kyckling' }]);
// Unticking a protein drops it and its pins; ticking it again adds it with its default method, pins stay gone.
A.toggleProtein('flaskkarre'); const offP = [P().proteins.map((x) => x.id), P().kitProtein];
A.toggleProtein('lax');
eq('toggleProtein', [offP, P().proteins.at(-1), P().kitProtein], [[['kyckling', 'notfars'], { grekisk: 'kyckling' }], { id: 'lax', method: 'ugn' }, { grekisk: 'kyckling' }]);
// sendPrep adds, never replaces: chili is already there and gets its pin, lax is already ticked and keeps ugn.
A.sendPrep({ chili: 'notfars', pesto: 'lax' }, [{ id: 'lax', method: 'sousvide' }, { id: 'linser', method: 'gryta' }]);
eq('sendPrep adds', [P().kits, P().proteins.map((x) => `${x.id}:${x.method}`), P().kitProtein],
  [['grekisk', 'texmex', 'chili', 'pesto'], ['kyckling:sousvide', 'notfars:ugn', 'lax:ugn', 'linser:gryta'], { grekisk: 'kyckling', chili: 'notfars', pesto: 'lax' }]);
A.setKitCarb('pesto', 'pasta'); A.setKitVeg('pesto', 'spenat'); A.setRegion('Malmö'); A.setVegMode('frysta'); A.setGoal({ weight: 90 });
eq('simple setters', [P().kitCarb, P().kitVeg, P().region, P().vegMode, P().goal.weight, P().goal.kind], [{ pesto: 'pasta' }, { pesto: 'spenat' }, 'Malmö', 'frysta', 90, 'behall']);
// Per-box slots: set, clear on purpose (null), reset one box and leave the others.
A.setSlot('pesto:0', 'kit', 'dill');
A.setSlot('chili:0', 'carb', 'ris'); A.setSlot('chili:0', 'veg', null);
const slotted = P().overrides['chili:0'];
A.resetBox('chili:0');
eq('setSlot and resetBox', [slotted, Object.keys(P().overrides)], [{ carb: 'ris', veg: null }, ['grekisk:0', 'pesto:0']]);
// Swap: each box gets the other's resolved contents, keyed by its own id, empty slots included; same index is a no-op.
A.setSlot('grekisk:0', 'protein', null); A.setSlot('grekisk:0', 'kit', null); A.setSlot('grekisk:0', 'carb', null);
const before = resolveBoxes(P());
const keep = P();
A.swapBoxes(1, 1);
const same = P() === keep;
A.swapBoxes(0, 4);
const after = resolveBoxes(P());
const look = (b: Box) => [b.kit?.id, b.protein?.id, b.carb?.id, b.veg?.id];
eq('swapBoxes', [same, look(before[0]), look(after[0]), look(after[4]), after[0].id, after[4].id],
  [true, [undefined, undefined, undefined, undefined], look(before[4]), look(before[0]), before[0].id, before[4].id]);
// Swapping before any protein is picked must not pin "none": the boxes stayed empty when the protein was ticked afterwards.
const midSwap = P();
S.setPlan((p) => ({ ...p, kits: ['teriyaki', 'grekisk'], proteins: [], kitProtein: {}, overrides: {} }));
A.swapBoxes(0, 5);
S.setPlan((p) => ({ ...p, proteins: [{ id: 'kyckling', method: 'ugn' }] }));
eq('swap before the protein is picked', resolveBoxes(P()).map((b) => `${b.kit?.id[0]}${missing(b).length}`), ['g0', 't0', 't0', 'g0', 'g0', 't0']);
S.setPlan(midSwap);
// Rensa allt: batch and cooking progress go, goal, box count, veg mode and region stay.
S.setCook({ done: { a: true }, bought: { b: true }, sub: { c: true }, ready: '18:00', at: 1, last: 2, clocks: { x: { end: 5 } } });
const cookSaved = JSON.parse(mem.get(CKEY)!).ready;
// "Har hemma" lives in its own key, so Rensa allt leaves it.
S.setHome((h) => ({ have: { ...h.have, sojasas: true } }));
A.clearAll();
eq('home survives clearAll', [mem.get('bulk:home:v1'), S.homeStore.get().have], ['{"have":{"sojasas":true}}', { sojasas: true }]);
eq('clearAll', [cookSaved, P().kits, P().proteins, P().kitProtein, P().kitCarb, P().kitVeg, P().overrides, P().boxes, P().goal.weight, P().vegMode, P().region, S.cookStore.get()],
  ['18:00', [], [], {}, {}, {}, {}, 6, 90, 'frysta', 'Malmö', { done: {}, bought: {}, sub: {}, ready: null, at: null, last: null, clocks: {} }]);
// Every button gives a tick: 23 light ones (8 ms), the big changes (two swaps, Rensa allt) a longer one; setGoal and a no-op swap none.
eq('haptics', [buzz.filter((ms) => ms === 8).length, buzz.filter((ms) => ms === 14).length, buzz.length], [23, 3, 26]);
// A ready batch replaces the plan's kits and clears the ticks as Rensa allt does; restore gives both back, home is untouched.
S.setCook((c) => ({ ...c, done: { prep: true }, bought: { ris: true }, sub: { a: true }, ready: '18:00', at: 5, last: 6 }));
const own = [P(), S.cookStore.get()];
const prevState = A.applyIdea(duo);
eq('applyIdea', [P().kits, P().kitProtein, P().boxes, P().region, JSON.stringify(Object.entries(S.cookStore.get()).sort()), prevState.plan === own[0], prevState.cook === own[1]],
  [['tikka', 'krapow'], { tikka: 'linser', krapow: 'kyckling' }, 6, 'Malmö', JSON.stringify(Object.entries(S.cookStore.initial).sort()), true, true]);
A.restore(prevState);
eq('restore', [mem.get(PKEY), mem.get(CKEY), mem.get('bulk:home:v1')], [JSON.stringify(own[0]), JSON.stringify(own[1]), '{"have":{"sojasas":true}}']);
// Fresh store instances (a query string gives a new module): nothing saved keeps the defaults object; a saved cook merges
// over the defaults; a set before any read builds on the saved plan; no window (server render) never reads storage.
const fresh = async (tag: string): Promise<typeof S> => import(`../src/lib/store.ts?${tag}`);
mem.delete(PKEY); mem.set(CKEY, JSON.stringify({ ready: '17:30' }));
const F1 = await fresh('empty');
eq('store: nothing saved', [F1.planStore.get() === F1.planStore.initial, F1.cookStore.get().ready, F1.cookStore.get().done], [true, '17:30', {}]);
mem.set(PKEY, JSON.stringify({ ...DEFAULT_PLAN, boxes: 12 }));
const F2 = await fresh('set');
F2.setPlan((p) => ({ ...p, kits: [] }));
eq('store: set reads first', F2.planStore.get().boxes, 12);
const win = (globalThis as { window?: unknown }).window;
delete (globalThis as { window?: unknown }).window;
const F3 = await fresh('ssr');
eq('store: no window, no storage', F3.planStore.get().boxes, 8);
// The storage listener goes on with the first subscriber and off with the last; a cleared storage (key null) gives the defaults.
const events: string[] = [];
(globalThis as { window?: unknown }).window = { addEventListener: (t: string) => events.push('+' + t), removeEventListener: (t: string) => events.push('-' + t) };
const F4 = await fresh('listener');
const [offA, offB] = [F4.planStore.subscribe(() => {}), F4.planStore.subscribe(() => {})];
offA(); const midway = [...events]; offB();
eq('store: one storage listener', [midway, events], [['+storage'], ['+storage', '-storage']]);
const had = F4.planStore.get().boxes;
mem.clear(); F4.planStore.onStorage({ key: null } as StorageEvent);
eq('store: storage cleared', [had, F4.planStore.get().boxes, F4.homeStore.get()], [12, DEFAULT_PLAN.boxes, { have: {} }]);
// A tick on Välj sets every key of the good and keeps the picked chain and keys it doesn't know; a broken `have` is an empty one.
mem.set('bulk:home:v1', JSON.stringify({ have: null, chain: 'Coop' })); F4.homeStore.onStorage({ key: null } as StorageEvent);
eq('store: broken home', F4.homeStore.get(), { have: {}, chain: 'Coop' });
const homeWas = S.homeStore.get();
S.setHome({ have: { borta: true }, chain: 'Coop' });
A.setHaveGood(['citron|', 'citron|st'], true); const homeOn = S.homeStore.get();
A.setHaveGood(['citron|', 'citron|st'], false);
eq('setHaveGood', [homeOn, S.homeStore.get()], [true, false].map((v) => ({ have: { borta: true, 'citron|': v, 'citron|st': v }, chain: 'Coop' })));
S.setHome(homeWas);
// Saved under one unit (Ingredienser before 2026-12-30): the row in the other unit is at home too.
for (const k of ['citron|', 'citron|st']) {
  mem.set('bulk:home:v1', JSON.stringify({ have: { [k]: true, borta: true, ris: false } })); F4.homeStore.onStorage({ key: null } as StorageEvent);
  eq(`store: home under ${k}`, ['citron|', 'citron|st', 'borta', 'ris'].map((x) => F4.homeStore.get().have[x]), [true, true, true, false]);
}
(globalThis as { window?: unknown }).window = win;
// Prepp's marks: kept for the visit, in sessionStorage only; a kit or protein a deploy removed goes instead of crashing the page.
const visit = new Map([['bulk:prep:v1', JSON.stringify({ sel: { pesto: 'kyckling', borta: 'kyckling', chili: 'borta' } })]]);
(globalThis as { sessionStorage?: unknown }).sessionStorage = { getItem: (k: string) => visit.get(k) ?? null, setItem: (k: string, v: string) => void visit.set(k, v) };
const F5 = await fresh('prep');
const marks = F5.prepStore.get().sel;
F5.prepStore.set((s) => ({ sel: { ...s.sel, dill: 'lax' } }));
eq('prep marks survive a reload', [marks, JSON.parse(visit.get('bulk:prep:v1')!).sel, mem.has('bulk:prep:v1')], [{ pesto: 'kyckling' }, { pesto: 'kyckling', dill: 'lax' }, false]);
// Step by step: this visit only, wrong types become the default, and a new batch leaves it while Börja om only goes to the first step.
visit.set('bulk:walk:v1', JSON.stringify({ on: 1, step: 7 }));
const F6 = await fresh('walk');
const bad = F6.walkStore.get();
F6.walkStore.set({ on: true, step: 'veg' });
eq('walk store', [bad, JSON.parse(visit.get('bulk:walk:v1')!), mem.has('bulk:walk:v1')], [{ on: false, step: null }, { on: true, step: 'veg' }, false]);
S.setWalk({ on: true, step: 'veg' }); A.restartCook();
const again = S.walkStore.get(); A.clearAll();
eq('walk: Börja om stays in the view, Rensa allt leaves it', [again, S.walkStore.get()], [{ on: true, step: null }, { on: false, step: null }]);
// The hooks render the defaults on the server (static export), so hydration matches.
const { createElement } = await import('react');
const { renderToString } = await import('react-dom/server');
eq('hooks: server snapshot', renderToString(createElement(() => `${S.usePlan().boxes} ${S.useCook().ready}`)), '8 null');

// Fridge or freezer (2026-12-03): the fridge takes 3 days of boxes, lax first and at most 2 days of it, the freezer the rest.
// 20 boxes at 2 a day, lax and kyckling 10 each: 6 in the fridge (4 lax, 2 kyckling), 14 frozen.
const kept = (p: Plan) => { const cs = resolveBoxes(p).map((b) => calcBox(b, p, null)); return { st: storage(cs, eatPerDay(p.goal)), text: schedule(cs, p).steps.find((s) => s.id === 'store')!.details }; };
const laxOf = (st: ReturnType<typeof storage>, on: boolean) => st.filter((x) => (x.c.box.protein!.id === 'lax') === on).reduce((s, x) => s + x.fridge, 0);
const p20: Plan = { ...DEFAULT_PLAN, boxes: 20, proteins: [{ id: 'kyckling', method: 'ugn' }, { id: 'lax', method: 'ugn' }] };
const k20 = kept(p20);
eq('storage 20 boxes', [k20.st.reduce((s, x) => s + x.n, 0), laxOf(k20.st, true), laxOf(k20.st, false), k20.st.every((x) => x.fridge <= x.n), k20.text],
  [20, 4, 2, true, '6 lådor i kylen och 14 i frysen. Kylens lådor räcker 3 dagar med 2 om dagen. Ät laxen först, inom 2 dagar.']);
// Round the kinds: default 8 boxes are teriyaki-kyckling 3, grekisk-kyckling 1, grekisk-nötfärs 2, texmex-nötfärs 2; six slots give 2, 1, 2, 1.
const k8 = kept(DEFAULT_PLAN);
eq('storage default', [k8.st.map((x) => [x.c.box.kit!.id, x.c.box.protein!.id[0], x.n, x.fridge].join(' ')), k8.text],
  [['teriyaki k 3 2', 'grekisk k 1 1', 'grekisk n 2 2', 'texmex n 2 1'], '6 lådor i kylen och 2 i frysen. Kylens lådor räcker 3 dagar med 2 om dagen.']);
// Everything fits: 4 boxes, 2 days. Advanced goal at 3 a day keeps 9, at 1 a day 3 (one day's box reads "dag").
eq('storage small and per day', [kept({ ...DEFAULT_PLAN, boxes: 4 }).text, kept({ ...p20, goal: { ...p20.goal, mode: 'advanced', perDay: 3 } }).text,
  kept({ ...DEFAULT_PLAN, boxes: 1, goal: { ...DEFAULT_PLAN.goal, mode: 'advanced', perDay: 1 } }).text, eatPerDay({ ...DEFAULT_PLAN.goal, perDay: 3 }), eatPerDay({ ...DEFAULT_PLAN.goal, mode: 'off', perDay: 1 })],
  ['Alla 4 lådor i kylen. De räcker 2 dagar med 2 om dagen.', '9 lådor i kylen och 11 i frysen. Kylens lådor räcker 3 dagar med 3 om dagen. Ät laxen först, inom 2 dagar.',
    'Lådan i kylen. Den räcker 1 dag med 1 om dagen.', 2, 2]);

// Calendar file for a long step (2026-12-03): whole minutes in UTC, a reminder at the start and one at the end, CRLF lines.
eq('ics', ics('form-flaskkarre', 'Fläskkarré i form, 150 °C', 'Klart: a;b\\c', Date.UTC(2026, 11, 3, 12, 15, 59, 999), Date.UTC(2026, 11, 3, 15, 45, 30), Date.UTC(2026, 11, 3, 9, 0, 5)).split('\r\n'), [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//buildapp.se//Bulk//SV', 'BEGIN:VEVENT',
  'UID:form-flaskkarre-20261203T121500Z@buildapp.se', 'DTSTAMP:20261203T090000Z', 'DTSTART:20261203T121500Z', 'DTEND:20261203T154500Z', 'SUMMARY:Fläskkarré i form\\, 150 °C',
  'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Fläskkarré i form\\, 150 °C', 'TRIGGER:PT0S', 'END:VALARM',
  'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Klart: a\\;b\\\\c', 'TRIGGER;RELATED=END:PT0S', 'END:VALARM',
  'END:VEVENT', 'END:VCALENDAR', '']);

// Service worker: whatever fails during a deploy, every cached page keeps all the files it names, or it is dead offline.
// Two pages' worth of site in memory: deploy 'a' cached whole, then deploy 'b' with some requests failing.
const swRun = async (fail: RegExp) => {
  const boxes = new Map<string, Map<string, Response>>(), on: Record<string, (e: unknown) => void> = {};
  let dep = 'a', bad = /^$/, clock = 1;
  const path = (r: string | { url: string }) => (typeof r === 'string' ? r : new URL(r.url).pathname);
  const open = async (n: string) => { const m = boxes.get(n) ?? new Map<string, Response>(); boxes.set(n, m);
    return { match: async (r: string) => m.get(path(r))?.clone(), put: async (r: string, res: Response) => void m.set(path(r), res) }; };
  const caches = { open, keys: async () => [...boxes.keys()], delete: async (n: string) => boxes.delete(n),
    match: async (r: string) => [...boxes.values()].find((m) => m.has(path(r)))?.get(path(r))?.clone() };
  const fetch = async (r: string) => (bad.test(path(r)) ? new Response('', { status: 503 }) : new Response(path(r).endsWith('/') ? `${dep} "/bulk/_next/static/${dep}.js"` : 'js'));
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { caches, fetch, Response, URL, setTimeout, clearTimeout, Date: { now: () => clock++ },
    self: { location: { origin: 'https://x' }, skipWaiting() {}, clients: { claim() {} }, addEventListener: (t: string, f: (e: unknown) => void) => { on[t] = f; } } });
  const fire = async (type: string, url = '') => {
    const waits: Promise<unknown>[] = [];
    on[type]({ request: { method: 'GET', url: 'https://x' + url, mode: 'navigate' }, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<unknown>) => waits.push(p) });
    for (let i = 0; i < waits.length; i++) await waits[i];
    await new Promise((f) => setTimeout(f, 5)); // put() is not awaited by the worker
  };
  await fire('install');
  [dep, bad] = ['b', fail];
  await fire('fetch', '/bulk/tillagning/');
  const look = () => Promise.all(['', 'ingredienser/', 'tillagning/', 'prepp/'].map(async (u) => {
    const v = (await (await caches.match('/bulk/' + u))?.text())?.[0];
    return !v ? 'gone' : (await caches.match(`/bulk/_next/static/${v}.js`)) ? v : v + ' broken';
  }));
  const now = await look();
  bad = /^$/;
  await fire('fetch', '/bulk/');
  return [now.join(), (await look()).join()]; // the next view, of another page, completes the deploy
};
eq('offline after a deploy: whole, Prepp failing, its files failing', [await swRun(/^$/), await swRun(/prepp/), await swRun(/b\.js/)],
  [['b,b,b,b', 'b,b,b,b'], ['b,b,b,a', 'b,b,b,b'], ['a,a,a,a', 'b,b,b,b']]);

// Drift vs grammat (only where the sibling repo exists, i.e. locally).
const gpath = new URL('../../recept/nutrients.json', import.meta.url);
if (existsSync(gpath)) {
  const gm = JSON.parse(readFileSync(gpath, 'utf8')) as Record<string, { kcal: number; protein: number; carbs: number; fat: number }>;
  for (const [id, x] of Object.entries(INGR)) {
    if (!('gm' in x) || !x.gm) continue;
    const r = gm[x.gm];
    if (!r) { fails.push(`grammat saknar ${x.gm}`); continue; }
    eq(`grammat ${id}`, x.n, [r.kcal, r.protein, r.carbs, r.fat]);
  }
}

if (fails.length) { console.error(`FAIL ${fails.length}\n` + fails.join('\n')); process.exit(1); }
console.log('check ok');
