'use client';
import { AnimatePresence, motion } from 'motion/react';
import { Fragment } from 'react';
import { t } from '@/i18n/sv';
import { BASES, KITS, PROTEINS, INGR, CARBS, VEGS, byId, DEFAULT_METHOD, type Base, type Kit, type KitItem, type MethodId } from '@/lib/data';
import { calcBox, fmtG, fmtMin, fmtQty, nf, spare, split } from '@/lib/calc';
import { MAX_BOXES, setBoxes, setMethod, setVegMode, toggleKit, toggleProtein } from '@/lib/actions';
import { useBatch } from '@/lib/useBatch';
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

/** Kits as a tree under their shared base: kits on the same base share one pot. */
export function KitPicker() {
  const { plan } = useBatch();
  const groups = [...BASES.map((b) => ({ base: b as Base | undefined, kits: KITS.filter((k) => k.base === b.id) })), { base: undefined, kits: KITS.filter((k) => !k.base) }];
  return (
    <motion.div variants={stagger.parent} initial="hidden" animate="show" className="flex flex-col gap-5">
      {groups.map(({ base, kits }) => {
        const picked = kits.filter((k) => plan.kits.includes(k.id)).length;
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
              {kits.map((k) => <KitCard key={k.id} k={k} />)}
            </div>
          </motion.div>
        );
      })}
    </motion.div>
  );
}

function KitCard({ k }: { k: Kit }) {
  const { plan, t: tg } = useBatch();
  const counts = split(plan.boxes, Math.max(1, plan.kits.length));
  const idx = plan.kits.indexOf(k.id);
  const sel = idx >= 0;
  // Preview box: the kit's own defaults, sized to the current goal.
  const pr = byId(PROTEINS, k.protein[0]);
  const box = calcBox({ i: 0, id: '', kit: k, protein: pr, method: DEFAULT_METHOD(pr), carb: byId(CARBS, k.carb), veg: byId(VEGS, k.veg) }, plan, tg);
  const list = (xs: readonly KitItem[]) => xs.map((x) => x.name.toLowerCase()).join(', ');
  return (
    <motion.button layout variants={stagger.child} whileTap={{ scale: 0.985 }} onClick={() => toggleKit(k.id)}
      aria-pressed={sel} style={{ '--hue': k.hue } as React.CSSProperties} transition={spring}
      className={`group relative flex flex-col gap-2 overflow-hidden rounded-xl border p-3 text-left transition-colors ${sel ? 'border-ink bg-surface shadow-[0_8px_24px_-16px_rgba(35,33,29,.5)]' : 'border-line hover:border-muted'}`}>
      <span className="flex w-full items-center gap-3">
        <span className="relative shrink-0">
          <KitArt kit={k} size={64} spin={sel} />
          <AnimatePresence initial={false}>
            {sel && (
              <motion.span key={counts[idx]} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring}
                className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1 font-mono text-[11px] text-on-ink">
                ×{counts[idx]}
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{k.name}</span>
          <span className="text-[13px] text-muted">{k.tagline}</span>
        </span>
        <span className="flex flex-col items-end font-mono text-[11px] leading-tight">
          <span>{nf(box.m[0])} kcal</span><span className="text-muted">{nf(box.m[1])} g P</span>
        </span>
      </span>
      <span className="text-[12px] leading-snug text-muted">
        {/* Every protein the kit suits; the ones picked in step 2 stand out, so matching kits are easy to spot. */}
        {k.protein.map((id, i) => {
          const on = plan.proteins.some((x) => x.id === id);
          return <span key={id}>{i > 0 && <span className="text-muted"> · </span>}<span className={on ? 'font-semibold text-ink' : ''}>{byId(PROTEINS, id).name}</span></span>;
        })}
        <span> · {byId(CARBS, k.carb).name.toLowerCase()}, {byId(VEGS, k.veg).name.toLowerCase()}.</span>{' '}
        {k.base && <>På {byId(BASES, k.base).name.toLowerCase()}. </>}
        {k.mix.length > 0 && <>{k.base ? 'Plus' : 'I såsen'}: {list(k.mix)}. </>}
        {k.top.length > 0 && <>Toppas: {list(k.top)}.</>}
      </span>
      <AnimatePresence initial={false}>
        {sel && (
          <motion.span initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="block overflow-hidden">
            <span className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-t border-line-soft pt-2 text-[12px]">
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
