'use client';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { Fragment, useMemo, useState } from 'react';
import { t } from '@/i18n/sv';
import { baseBatches, boxTypes, fmtG, fmtNeed, fmtPacks, fmtQty, nf, partMacro, type BaseBatch, type BoxCalc, type Part, type ShopRow } from '@/lib/calc';
import type { Macro } from '@/lib/data';
import { BASES, byId } from '@/lib/data';
import { basket, forRegion, listPrices, live, needs, PRICES, type Chain, type ListPrice } from '@/lib/price';
import { useBatch, useToday } from '@/lib/useBatch';
import { setCook, setHome, useCook, useHome } from '@/lib/store';
import { setHaveGood } from '@/lib/actions';
import { goodId, goods } from '@/lib/tobuy';
import { haptic } from '@/lib/haptics';
import { Num } from './Num';
import { BoxCount, Check } from './Pickers';
import { DealTag, fmtDay } from './Prices';
import { spring, stagger } from './ui';
import { KitArt } from './KitArt';

const CATS = ['kött', 'grönt', 'fryst', 'mejeri', 'skafferi'] as const;
const MC = ['var(--p)', 'var(--c)', 'var(--f)'];

export function Ingredients() {
  const { calcs, shop, incomplete } = useBatch();
  const full = calcs.filter((c) => !c.missing.length);
  const types = boxTypes(full); // one card per distinct box recipe

  const bases = baseBatches(full);

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[clamp(26px,5vw,38px)] font-semibold tracking-[-0.03em]">{t.ing.title(full.length)}</h1>
        <p className="text-muted">{t.ing.sub}</p>
        {incomplete.length > 0 && <Link href="/" transitionTypes={['nav-back']} className="text-[13px] text-warn underline">{t.missing(incomplete.length)}</Link>}
      </div>
      {/* On paper this page is the shopping list: the cards and controls stay on the screen. */}
      <div className="flex max-w-[520px] flex-col gap-2 print:hidden"><div className="label">{t.sec.boxes}</div><BoxCount /></div>

      {bases.length > 0 && (
        <motion.div variants={stagger.parent} initial="hidden" animate="show" className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))] print:hidden">
          {bases.map((b) => <BaseCard key={b.base.id} b={b} />)}
        </motion.div>
      )}

      <motion.div variants={stagger.parent} initial="hidden" animate="show" className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))] print:hidden">
        {types.map(({ c, n }) => <BoxCard key={c.box.i} c={c} n={n} />)}
      </motion.div>

      <ShoppingList shop={shop} />

      <div className="flex justify-end print:hidden">
        <Link href="/tillagning" transitionTypes={['nav-forward']} onClick={() => haptic()} className="group flex gap-6 rounded-xl bg-ink px-5 py-3.5 font-semibold text-on-ink">
          <span>{t.toCook}</span><span className="transition-transform group-hover:translate-x-1">→</span>
        </Link>
      </div>
    </div>
  );
}

/** One shared base, cooked once for all its boxes: total amounts, per box, and which kits it becomes. */
function BaseCard({ b }: { b: BaseBatch }) {
  return (
    <motion.article variants={stagger.child} className="flex flex-col gap-3 rounded-2xl border-2 border-ink bg-surface p-5">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-[17px] font-semibold">{b.base.name} <span className="font-mono text-muted">× {b.n}</span></div>
        <div className="label">{b.base.pot}</div>
      </div>
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1 text-sm">
        <span className="label">{t.ing.perBox}</span><span className="label text-right">1</span><span className="label text-right">{t.base.forBoxes(b.n)}</span>
        {b.base.items.map((x) => (
          <Fragment key={x.name}>
            <span>{x.name}</span>
            <span className="text-right font-mono text-[13px] text-muted">{fmtQty(x.q, x.u)}</span>
            <span className="text-right font-mono text-[13px]">{fmtQty(x.q * b.n, x.u)}</span>
          </Fragment>
        ))}
      </div>
      <div className="flex flex-col gap-1 border-t border-line-soft pt-3 text-[13px]">
        <div className="label">{t.base.twists}</div>
        {b.kits.map(({ kit, n }) => (
          <div key={kit.id} className="flex items-center gap-2" style={{ '--hue': kit.hue } as React.CSSProperties}>
            <span className="kit-bg h-2 w-2 shrink-0 rounded-sm" />
            <span className="whitespace-nowrap font-semibold">{kit.name}</span>
            <span className="min-w-0 truncate text-muted">{kit.mix.length ? '+ ' + kit.mix.map((x) => x.name.toLowerCase()).join(', ') : ''}</span>
            <span className="ml-auto font-mono text-muted">×{n}</span>
          </div>
        ))}
      </div>
      <div className="rounded-lg bg-bg px-3 py-2 text-[12px] text-muted">{b.base.how}</div>
    </motion.article>
  );
}

function BoxCard({ c, n }: { c: BoxCalc; n: number }) {
  const e = [c.m[1] * 4, c.m[2] * 4, c.m[3] * 9];
  const et = e[0] + e[1] + e[2] || 1;
  const k = c.box.kit!;
  return (
    <motion.article variants={stagger.child} style={{ '--hue': k.hue } as React.CSSProperties}
      className="relative mt-16 flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 pt-24">
      <span className="absolute -top-16 left-1/2 -translate-x-1/2"><KitArt kit={k} size={168} spin /></span>
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <div className="text-[17px] font-semibold">{k.name}</div>
          <div className="text-[13px] text-muted">{c.box.protein!.name} · {c.box.carb!.name} · {c.box.veg!.name}</div>
        </div>
        <div className="font-mono text-[13px] text-muted">×{n}</div>
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-[44px] font-semibold leading-none tracking-[-0.04em]"><Num v={c.m[0]} /></span>
        <span className="text-[13px] text-muted">{t.ing.kcalBox}</span>
      </div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        {e.map((x, i) => <motion.div key={i} className="h-full" style={{ background: MC[i] }} initial={{ width: 0 }} animate={{ width: `${(x / et) * 100}%` }} transition={{ ...spring, delay: 0.1 + i * 0.05 }} />)}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {t.ing.macros.map((l, i) => (
          <div key={l} className="flex flex-col">
            <span className="flex items-center gap-1.5 text-[12px] text-muted"><span className="h-2 w-2 rounded-sm" style={{ background: MC[i] }} />{l}</span>
            <span className="text-[17px] font-semibold"><Num v={c.m[i + 1]} /> g</span>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1 border-t border-line-soft pt-3 text-sm">
        <div className="label mb-0.5">{t.ing.perBox}</div>
        {k.base && <PartRow name={byId(BASES, k.base).name} qty={t.base.portion} m={sum(c.parts.filter((x) => x.role === 'bas'))} />}
        {c.parts.filter((x) => x.role !== 'olja' && x.role !== 'bas').map((x, i) => (
          <PartRow key={i} name={`${x.role === 'topp' ? '+ ' : ''}${x.name}`} muted={x.role === 'topp'} qty={x.u === 'g' && x.cooked ? `${nf(x.q)} g rå` : fmtQty(x.q, x.u)} m={partMacro(x)} />
        ))}
        {/* Oil for the trays, so the rows add up to the box. */}
        {c.parts.some((x) => x.role === 'olja') && <PartRow name={t.ing.oil} qty={fmtG(c.parts.filter((x) => x.role === 'olja').reduce((s, x) => s + x.q, 0))} m={sum(c.parts.filter((x) => x.role === 'olja'))} />}
      </div>
      <div className="rounded-lg bg-bg px-3 py-2 text-[12px] text-muted">{t.cook.heat}: {k.heat} {k.tip}</div>
    </motion.article>
  );
}

const sum = (parts: Part[]): Macro | null => {
  const ms = parts.map(partMacro).filter((m): m is Macro => !!m);
  return ms.length ? ms.reduce<Macro>((a, m) => [a[0] + m[0], a[1] + m[1], a[2] + m[2], a[3] + m[3]], [0, 0, 0, 0]) : null;
};

/** An ingredient in a box: amount, and under it kcal and the three macros for that amount. */
function PartRow({ name, qty, m, muted }: { name: string; qty: string; m: Macro | null; muted?: boolean }) {
  return (
    <div className="flex flex-col">
      <div className={`flex justify-between gap-3 ${muted ? 'text-muted' : ''}`}><span>{name}</span><span className="font-mono text-[13px]">{qty}</span></div>
      {m && <div className="font-mono text-[11px] text-muted">{t.ing.partMacro(nf(m[0]), nf(m[1], 1), nf(m[2], 1), nf(m[3], 1))}</div>}
    </div>
  );
}

export function ShoppingList({ shop }: { shop: ShopRow[] }) {
  const cook = useCook();
  // "Har hemma" rows leave the list and the copied text; they wait folded under it.
  const { have, chain } = useHome();
  const lists = useListPrices(shop, have);
  const list = lists.all.find((x) => x.store.chain === chain) ?? lists.all.find((x) => x.store.chain === lists.best) ?? lists.all.at(0);
  const setHave = (r: ShopRow, v: boolean) => setHaveGood(goods().get(goodId(r))?.keys ?? [r.key], v);
  const home = shop.filter((r) => have[r.key]);
  const buy = shop.filter((r) => !have[r.key]);
  const measured = buy.filter((r) => r.u === 'g' || r.u === 'ml');
  const spices = buy.filter((r) => !(r.u === 'g' || r.u === 'ml'));
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  const toggle = (k: string) => { haptic(); setCook((s) => ({ ...s, bought: { ...s.bought, [k]: !s.bought[k] } })); };
  const line = (r: ShopRow) => `${r.name}: ${r.packs.length ? fmtPacks(r.packs, r.u) : fmtNeed(r)}`;
  const copy = async () => {
    const txt = [...CATS.flatMap((cat) => measured.filter((r) => r.cat === cat).map(line)), ...spices.map(line)].join('\n');
    // A blocked clipboard (permission, insecure context, old WebView) used to fail silently: the button never changed.
    try { await navigator.clipboard.writeText(txt); setCopied('ok'); haptic(); } catch { setCopied('fail'); }
    setTimeout(() => setCopied(null), 2400);
  };
  const groups = CATS.map((cat) => ({ cat, rows: measured.filter((r) => r.cat === cat) })).filter((g) => g.rows.length);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold tracking-tight">Inköpslista</h2>
        <button onClick={() => window.print()} className="hit ml-auto mr-2 rounded-full border border-line px-3 py-1.5 text-[13px]">{t.print}</button>
        <motion.button whileTap={{ scale: 0.95 }} onClick={copy} disabled={!buy.length} className="hit rounded-full disabled:opacity-50 border border-line px-3 py-1.5 text-[13px]">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={String(copied)} aria-live="polite" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="block">{copied === 'ok' ? t.ing.copied : copied === 'fail' ? t.ing.copyFail : t.ing.copy}</motion.span>
          </AnimatePresence>
        </motion.button>
      </div>
      {!buy.length && home.length > 0 && <p className="text-muted">{t.ing.allHome}</p>}
      {list && <Totals all={lists.all} list={list} />}
      <div className="grid gap-x-10 gap-y-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
        {groups.map((g) => (
          <div key={g.cat} className="flex flex-col">
            <div className="border-b border-ink pb-2 font-semibold">{t.ing.groups[g.cat]}</div>
            {g.rows.map((r) => <Row key={r.key} r={r} list={list} on={!!cook.bought[r.key]} onToggle={() => toggle(r.key)} onHome={() => setHave(r, true)} />)}
          </div>
        ))}
        {spices.length > 0 && (
          <div className="flex flex-col">
            <div className="border-b border-ink pb-2 font-semibold">{t.ing.spices}</div>
            {spices.map((r) => <Row key={r.key} r={r} on={!!cook.bought[r.key]} onToggle={() => toggle(r.key)} onHome={() => setHave(r, true)} />)}
          </div>
        )}
      </div>
      {home.length > 0 && (
        <details className="text-[13px] print:hidden">
          <summary className="hit w-fit cursor-pointer text-muted">{t.ing.homeN(home.length)}</summary>
          <div className="mt-2 flex max-w-[520px] flex-col">
            {home.map((r) => (
              <div key={r.key} className="flex items-center justify-between gap-3 border-b border-line py-1 text-muted">
                <span>{r.name}</span>
                <button onClick={() => setHave(r, false)} className="min-h-8 shrink-0 underline">{t.ing.homeUndo}</button>
              </div>
            ))}
          </div>
        </details>
      )}
      {list && <p className="max-w-[640px] text-[13px] text-muted [text-wrap:pretty]">{t.list.note}</p>}
      <p className="text-[12px] text-muted">{t.ing.source}</p>
    </section>
  );
}

/** The list priced per chain, none when nothing left on it has a price. `best`: the chain of the batch's cheapest store, as on Välj's cards. */
function useListPrices(shop: ShopRow[], have: Record<string, boolean>): { all: ListPrice[]; best?: Chain } {
  const { plan, calcs } = useBatch();
  const today = useToday() || PRICES.at;
  return useMemo(() => {
    const P = forRegion(PRICES, plan.region), offers = live(P, today);
    return {
      all: listPrices(shop, P, offers, have).filter((x) => x.kr > 0),
      best: basket(needs(boxTypes(calcs.filter((c) => !c.missing.length))), P, offers)?.store.chain,
    };
  }, [shop, have, plan.region, calcs, today]);
}

/** What the whole list costs at each chain; the pressed one's prices are on the rows. Paper gets the pressed one as a line. */
function Totals({ all, list }: { all: ListPrice[]; list: ListPrice }) {
  const { plan } = useBatch();
  const { chain } = list.store;
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label={t.list.shop} className="grid max-w-[520px] grid-cols-2 gap-2 print:hidden">
        {all.map((x) => {
          const on = x === list;
          return (
            <button key={x.store.chain} aria-pressed={on} onClick={() => { haptic(); setHome((s) => ({ ...s, chain: x.store.chain })); }}
              className={`flex flex-col rounded-xl border px-3 py-2.5 text-left transition-colors ${on ? 'border-ink bg-ink text-on-ink' : 'border-line hover:border-muted'}`}>
              <span className="flex items-center justify-between gap-2 font-semibold">{x.store.chain}{on && <Check on />}</span>
              <span className="flex flex-wrap items-baseline gap-x-1.5"><span className="text-[13px]">{t.list.ca}</span> <span className="num text-2xl font-semibold tracking-tight">{t.list.kr(nf(x.kr))}</span></span>
              {x.gaps > 0 && <span className={`text-[12px] ${on ? 'opacity-80' : 'text-muted'}`}>{t.list.gaps(x.gaps)}</span>}
            </button>
          );
        })}
      </div>
      <p className="hidden font-semibold print:block">{t.list.print(chain, nf(list.kr))}</p>
      <p className="text-[13px] text-muted">
        {list.tied > 1 ? t.list.tied(list.tied, chain, plan.region) : t.list.at(list.store.name)} {t.list.fetched(fmtDay(PRICES.at))}{list.unpriced > 0 && ` ${t.list.unpriced(list.unpriced)}`}
      </p>
    </div>
  );
}

function Row({ r, list, on, onToggle, onHome }: { r: ShopRow; list?: ListPrice; on: boolean; onToggle: () => void; onHome: () => void }) {
  // Two pack sizes break at the plus, never inside a pack.
  const main = (r.packs.length ? fmtPacks(r.packs, r.u) : fmtNeed(r)).split(' + ').map((x) => x.replaceAll(' ', '\u00a0')).join(' + ');
  const sub = [r.packs.length ? t.ing.need(fmtNeed(r)) : '', r.cooked ? t.ing.cooked(fmtG(r.cooked)) : ''].filter(Boolean).join(' · ');
  const price = list?.rows[r.key], offer = price?.offer;
  return (
    // The home button is a sibling, not a child: a button inside the checkbox is nested-interactive (WCAG 4.1.2).
    <div className="flex flex-wrap items-center justify-end gap-x-2 border-b border-line">
    <button role="checkbox" aria-checked={on} onClick={onToggle} className="flex flex-1 items-center gap-3 py-2.5 text-left">
      <Check on={on} />
      <span className={`flex flex-1 flex-col transition-colors ${on ? 'text-muted' : ''}`}>
        <span className="relative w-fit">
          {r.name}
          <motion.span className="absolute inset-x-0 top-1/2 h-px origin-left bg-ink" initial={false} animate={{ scaleX: on ? 1 : 0 }} transition={spring} />
        </span>
        {sub && <span className="text-[12px] text-muted">{sub}</span>}
        {offer && (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted">
            <DealTag o={offer} />{t.list.offer(fmtDay(offer.until), offer.member, offer.label.match(/^(\d+) för/)?.[1])}
          </span>
        )}
        {list && price && price.chain !== list.store.chain && <span className="text-[12px] text-muted">{t.list.gap(list.store.chain, price.chain)}</span>}
      </span>
      <span className={`flex max-w-[9.5rem] flex-col text-right font-mono text-sm ${on ? 'text-muted' : ''}`}>
        {main}
        {list && <span className={`num whitespace-nowrap text-[13px] ${price ? '' : 'text-muted'}`}>{price ? t.list.from(nf(price.kr)) : t.price.noPrice}</span>}
      </span>
    </button>
    <button onClick={onHome} aria-label={`${t.ing.home}: ${r.name}`} className="min-h-8 shrink-0 rounded-full border border-line px-2 text-[11px] text-muted">{t.ing.home}</button>
    </div>
  );
}
