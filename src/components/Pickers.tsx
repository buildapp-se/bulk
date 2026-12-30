'use client';
import { AnimatePresence, motion } from 'motion/react';
import { Fragment, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { t } from '@/i18n/sv';
import { BASES, PROTEINS, INGR, byId, type Base, type MethodId } from '@/lib/data';
import { fmtG, fmtMin, fmtQty, nf, spare, split, type BoxCalc, type Plan } from '@/lib/calc';
import { haptic } from '@/lib/haptics';
import { MAX_BOXES, setBoxes, setMethod, setVegMode, toggleKit, toggleProtein } from '@/lib/actions';
import { cheapest, kitCards, perBox, type KitCard as Priced, type PerBox } from '@/lib/kitprice';
import { useHome } from '@/lib/store';
import { atHome, goodId, leastToBuy, toBuy, type Good } from '@/lib/tobuy';
import { useBatch, usePrices } from '@/lib/useBatch';
import { HomeGoods } from './HomeGoods';
import { Num } from './Num';
import { Segmented, spring, stagger } from './ui';
import { KitArt } from './KitArt';

export function ProteinPicker() {
  const { plan } = useBatch();
  return (
    <motion.div variants={stagger.parent} initial="hidden" animate="show" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {PROTEINS.map((p) => {
        const sel = plan.proteins.find((x) => x.id === p.id);
        const n = INGR[p.ingr].n;
        const methods = Object.keys(p.methods) as MethodId[];
        return (
          // Whole card is the click target. The checkbox itself is the button at the top, a sibling of the method
          // toggle (a checkbox may not contain other controls); its click bubbles up to the card. The method toggle
          // stops the click so it doesn't also toggle the card.
          <motion.div key={p.id} variants={stagger.child} layout transition={spring}
            onClick={() => toggleProtein(p.id)}
            // Motion makes a whileTap element focusable; the checkbox button inside is the keyboard stop, so one Tab per protein.
            tabIndex={-1}
            whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}
            className={`flex cursor-pointer select-none flex-col gap-1 rounded-xl border p-3 transition-colors has-[[role=checkbox]:focus-visible]:ring-2 has-[[role=checkbox]:focus-visible]:ring-ink ${sel ? 'border-ink bg-surface shadow-[0_6px_20px_-12px_rgba(35,33,29,.45)]' : 'border-line hover:border-muted'}`}>
            <button role="checkbox" aria-checked={!!sel} className="flex flex-col gap-1 text-left outline-none">
              <span className="flex w-full items-center justify-between gap-2">
                <span className="font-semibold">{p.name}</span>
                <Check on={!!sel} />
              </span>
              <span className="font-mono text-[11px] text-muted">{nf(n[1], 1)} g P / 100 g</span>
            </button>
            <AnimatePresence initial={false}>
              {sel && methods.length > 1 && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
                  <div className="pt-1.5" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                    <Segmented id={`m-${p.id}`} small two={methods.length > 3} value={sel.method} onChange={(m) => setMethod(p.id, m)}
                      options={methods.map((m) => [m, t.method[m]] as const)} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            {sel && <span className="text-[11px] text-muted">{p.methods[sel.method]!.temp > 0 && `${p.methods[sel.method]!.temp} °C · `}{fmtMin(p.methods[sel.method]!.min)}</span>}
            {sel && p.methods[sel.method]!.hint && <span className="text-[11px] text-warn">{p.methods[sel.method]!.hint}</span>}
          </motion.div>
        );
      })}
    </motion.div>
  );
}

export function BoxCount() {
  const { plan, calcs } = useBatch();
  const n = plan.boxes;
  const left = spare(calcs.filter((c) => !c.missing.length));
  return (
    <div className="flex flex-col gap-2">
    <div className="flex items-stretch gap-2">
      {[4, 8, 12].map((v) => (
        <motion.button key={v} whileTap={{ scale: 0.95 }} onClick={() => setBoxes(v)} aria-pressed={v === n}
          className={`relative h-14 flex-1 rounded-xl border text-[22px] font-semibold tracking-tight ${v === n ? 'border-ink text-on-ink' : 'border-line'}`}>
          {v === n && <motion.span layoutId="count-pill" className="absolute inset-0 rounded-xl bg-ink" transition={spring} />}
          <span className="relative">{v}</span>
        </motion.button>
      ))}
      <div className="flex h-14 flex-[1.4] items-center justify-between rounded-xl border border-line px-1">
        <motion.button whileTap={{ scale: 0.85 }} onClick={() => setBoxes(n - 1)} className="h-11 w-11 rounded-lg text-xl" aria-label="Färre">−</motion.button>
        <Num v={n} className="text-[22px] font-semibold" />
        <motion.button whileTap={{ scale: 0.85 }} onClick={() => setBoxes(n + 1)} className="h-11 w-11 rounded-lg text-xl" aria-label="Fler">+</motion.button>
      </div>
    </div>
    {/* Whole pieces (karré) are bought in packs: say how far the meat stretches, so the count can go up to use it. */}
    {left.map((x) => (
      <p key={x.name} className="flex flex-wrap items-baseline gap-x-2 text-[13px] text-muted">
        <span>{t.spare(x.name, fmtG(x.bought), fmtG(x.need), x.extra)}</span>
        {n < MAX_BOXES && <button className="hit underline" onClick={() => setBoxes(n + x.extra)}>{t.spareUse(Math.min(MAX_BOXES, n + x.extra))}</button>}
      </p>
    ))}
    </div>
  );
}

/** Kits as a tree under their shared base (kits on the same base share one pot), or as one list, cheapest or least shopping first. */
export function KitPicker() {
  const { plan, t: goal, calcs, shop } = useBatch();
  const { P, offers } = usePrices();
  const { have } = useHome();
  // null = never touched: the tree fades in on arrival only, not when the visitor comes back to it.
  const [order, setOrder] = useState<'bas' | 'billig' | 'kop' | null>(null);
  const { goal: g, proteins, kitProtein, kitCarb, kitVeg, vegMode } = plan;
  // What kitCards reads. Not plan.kits or plan.boxes, so a tap doesn't price 32 kits again.
  const cards = useMemo(() => kitCards(plan, goal, P, offers), [g, proteins, kitProtein, kitCarb, kitVeg, vegMode, P, offers]); // eslint-disable-line react-hooks/exhaustive-deps
  const home = useMemo(() => atHome(have), [have]);
  const kop = order === 'kop';
  // Only while it is shown: a dragged goal slider makes new cards on every frame.
  const buys = useMemo(() => {
    if (!kop) return null;
    const got = new Set([...home, ...shop.map(goodId)]);
    return new Map(cards.map((x) => [x.kit.id, toBuy(x.c, got)]));
  }, [kop, cards, shop, home]);
  // The figures follow every tap, the order doesn't: it is taken when chosen, when the goods at home change and on Sortera om.
  const best = buys && leastToBuy(cards, (x) => buys.get(x.kit.id)!.length).map((x) => x.kit.id);
  const at = [...home].join('|');
  const [snap, setSnap] = useState<{ at: string; ids: string[] } | null>(null);
  const fresh = snap?.at === at;
  if (best && !fresh) setSnap({ at, ids: best });
  const ids = best && (fresh ? snap.ids : best);
  const choose = (v: 'bas' | 'billig' | 'kop') => { if (v !== order) { setSnap(null); setOrder(v); } };
  const resort = (e: React.MouseEvent<HTMLElement>) => {
    // The button is about to go: leave focus on the order it belongs to.
    e.currentTarget.parentElement!.parentElement!.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ preventScroll: true });
    haptic();
    setSnap(null);
  };
  const counts = split(plan.boxes, Math.max(1, plan.kits.length));
  const card = (x: Priced) => {
    const idx = plan.kits.indexOf(x.kit.id);
    // Picked: its real boxes, so choices per kit and per box count. None complete: as before the tap.
    const mine = idx < 0 ? [] : calcs.filter((c) => c.box.kit?.id === x.kit.id && !c.missing.length);
    return <KitCard key={x.kit.id} x={x} mine={mine} cost={mine.length ? perBox(mine, P, offers) : x.cost} n={idx < 0 ? null : counts[idx]} ticked={proteins} buy={buys?.get(x.kit.id)} />;
  };
  const groups = [...BASES.map((b) => ({ base: b as Base | undefined, xs: cards.filter((x) => x.kit.base === b.id) })), { base: undefined, xs: cards.filter((x) => !x.kit.base) }];
  return (
    <div className="flex flex-col gap-4">
      <HomeGoods home={home} />
      <div className="flex flex-col gap-1.5">
        <Segmented id="kit-order" label={t.kits.order} value={order ?? 'bas'} onChange={choose} options={(['bas', 'billig', 'kop'] as const).map((v) => [v, t.kits.by[v]] as const)} />
        <div className="flex items-start gap-4 text-[12px] text-muted">
          <p className="min-w-0 flex-1 [text-wrap:pretty]">{kop ? t.kits.fineBuy : t.kits.fine}</p>
          {best && best.join() !== ids!.join() && <button onClick={resort} className="hit shrink-0 text-[13px] font-semibold text-ink underline">{t.kits.resort}</button>}
        </div>
      </div>
      {order === 'billig' || ids ? (
        <div className="grid grid-cols-1 items-start gap-1.5 sm:grid-cols-2">{(ids ? ids.map((id) => cards.find((x) => x.kit.id === id)!) : cheapest(cards)).map(card)}</div>
      ) : (
        <motion.div variants={stagger.parent} initial={order ? false : 'hidden'} animate="show" className="flex flex-col gap-4">
          {groups.map(({ base, xs }) => {
            const picked = xs.filter((x) => plan.kits.includes(x.kit.id)).length;
            return (
              <motion.div key={base?.id ?? 'egen'} variants={stagger.parent} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="flex items-baseline gap-2">
                    <span className="font-semibold">{base?.name ?? t.base.own}</span>
                    <span className="text-[12px] text-muted">{base ? base.items.map((x) => x.name.toLowerCase()).join(', ') : t.base.ownHint}</span>
                  </span>
                  <AnimatePresence initial={false}>
                    {base && picked > 1 && (
                      <motion.span key={picked} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}
                        className="rounded-full bg-ink px-2 py-0.5 font-mono text-[11px] text-on-ink">{t.base.tip(picked, base.name, base.pot)}</motion.span>
                    )}
                  </AnimatePresence>
                </div>
                <div className="grid grid-cols-1 items-start gap-1.5 border-l-2 border-line pl-3 sm:grid-cols-2">
                  {xs.map(card)}
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}

/** Keep `el` where it is on screen through a change further up: a kit can add or remove BoxCount's "räcker till" line. */
function stay(el: HTMLElement, change: () => void) {
  const y = el.getBoundingClientRect().top;
  flushSync(change);
  scrollBy({ top: el.getBoundingClientRect().top - y, behavior: 'instant' });
}

/** `mine`: the kit's complete boxes in the batch, [] before it is picked. `n`: its number of boxes, null = not picked. `buy`: goods it adds, in the tagline's place while the list is ordered on them. */
function KitCard({ x, mine, cost, n, ticked, buy }: { x: Priced; mine: BoxCalc[]; cost: PerBox | null; n: number | null; ticked: Plan['proteins']; buy?: Good[] }) {
  const k = x.kit;
  const sel = n !== null;
  const boxes = mine.length ? mine : [x.c];
  const box = boxes[0];
  const avg = (i: 0 | 1) => boxes.reduce((s, c) => s + c.m[i], 0) / boxes.length;
  // Say which protein the figures are for, unless the bold one in the list already does.
  const on = k.protein.filter((id) => ticked.some((p) => p.id === id));
  const used = [...new Set(boxes.map((c) => c.box.protein!))];
  const plain = used.length === 1 && used[0].id === (k.protein.length === 1 ? k.protein[0] : on.length === 1 ? on[0] : '');
  return (
    // No `layout`: its transforms switch off the browser's scroll anchoring, and the opening height moves the neighbours anyway.
    <motion.button variants={stagger.child} whileTap={{ scale: 0.985 }} onClick={(e) => stay(e.currentTarget, () => toggleKit(k.id))}
      aria-pressed={sel} style={{ '--hue': k.hue } as React.CSSProperties} transition={spring}
      className={`group relative flex flex-col gap-1 overflow-hidden rounded-xl border px-3 py-1.5 text-left transition-colors ${sel ? 'border-ink bg-surface shadow-[0_8px_24px_-16px_rgba(35,33,29,.5)]' : 'border-line hover:border-muted'}`}>
      <span className="flex w-full items-center gap-3">
        <span className="relative flex shrink-0">
          <KitArt kit={k} size={56} spin={sel} />
          <AnimatePresence initial={false}>
            {sel && (
              <motion.span key={n} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring}
                className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1 font-mono text-[11px] text-on-ink">
                ×{n}
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        {/* Three rows, name, tagline and proteins, each with a figure at its end. */}
        <span className="flex min-w-0 flex-1 flex-col leading-[1.3]">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="min-w-0 font-semibold">{k.name}</span>
            <span className="ml-auto text-right">
              {cost && <span className="num font-semibold">{t.kits.kr(nf(cost.kr), cost.low)}</span>}
              {!plain && <span className="text-[12px] text-muted"> {used.length > 1 ? t.kits.mixed : t.kits.with(used[0].name)}</span>}
            </span>
          </span>
          {buy ? (
            // The figure floats, so a long list of goods runs on under it.
            <span className="block text-[13px] text-muted">
              <span className="float-right ml-2 pt-[3px] font-mono text-[11px] leading-none text-ink">{nf(avg(0))} kcal</span>
              {mine.length ? t.kits.inBatch : !buy.length ? t.kits.none : <><span className="font-semibold text-ink">{t.kits.plus(buy.length)}</span> {t.kits.names(buy.map((g) => g.name))}</>}
            </span>
          ) : (
            <span className="flex items-baseline justify-between gap-2 text-[13px] text-muted">
              <span className="min-w-0">{k.tagline}</span><span className="shrink-0 font-mono text-[11px] text-ink">{nf(avg(0))} kcal</span>
            </span>
          )}
          <span className="flex items-baseline justify-between gap-2 text-[12px] text-muted">
            {/* Every protein the kit suits; the ones picked in step 2 stand out, so matching kits are easy to spot. */}
            <span className="min-w-0">{k.protein.map((id, i) => <span key={id}><span className={on.includes(id) ? 'font-semibold text-ink' : ''}>{byId(PROTEINS, id).name}</span>{i < k.protein.length - 1 && '\u00a0· '}</span>)}</span>
            <span className="shrink-0 font-mono text-[11px]">{nf(avg(1))} g P</span>
          </span>
        </span>
      </span>
      {/* Folded in Minst att köpa: three open cards would hide the figures the visitor came for. */}
      <AnimatePresence initial={false}>
        {sel && !buy && (
          <motion.span initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="block overflow-hidden">
            <span className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-t border-line-soft pt-2 text-[12px] leading-snug">
              {k.base && <><span>{byId(BASES, k.base).name}</span><span className="font-mono">{t.base.portion}</span></>}
              {box.parts.filter((x) => x.role !== 'olja' && x.role !== 'bas').map((x, i) => (
                <Fragment key={i}>
                  <span className={x.role === 'topp' ? 'text-muted' : ''}>{x.role === 'topp' ? '+ ' : ''}{x.name}</span>
                  <span className="font-mono">{x.u === 'g' && x.cooked ? `${nf(x.q)} g rå` : fmtQty(x.q, x.u)}</span>
                </Fragment>
              ))}
            </span>
            <span className="mt-2 block rounded-lg bg-bg px-2.5 py-1.5 text-[12px] text-muted">{k.tip}</span>
          </motion.span>
        )}
      </AnimatePresence>
      {sel && <motion.span layoutId={`kitbar-${k.id}`} className="kit-bg absolute inset-y-0 left-0 w-1" />}
    </motion.button>
  );
}

export function VegMode() {
  const { plan } = useBatch();
  return (
    <Segmented id="veg" value={plan.vegMode} onChange={setVegMode}
      options={(['rostade', 'frysta'] as const).map((id) => [id, <span key={id} className="flex flex-col items-start text-left"><span className="font-semibold">{t.veg[id][0]}</span><span className="text-[11px] font-normal text-muted">{t.veg[id][1]}</span></span>] as const)} />
  );
}

export function Check({ on }: { on: boolean }) {
  return (
    <span className={`flex h-5 w-5 items-center justify-center rounded-md border-[1.5px] transition-colors ${on ? 'border-ink bg-ink' : 'border-line'}`}>
      <motion.svg viewBox="0 0 16 16" className="h-3 w-3" initial={false} animate={{ opacity: on ? 1 : 0 }}>
        <motion.path d="M3 8.5l3 3 7-7" fill="none" stroke="var(--on-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
          initial={false} animate={{ pathLength: on ? 1 : 0 }} transition={{ duration: 0.25 }} />
      </motion.svg>
    </span>
  );
}
