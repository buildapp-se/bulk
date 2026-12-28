'use client';
import Link from 'next/link';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { t } from '@/i18n/sv';
import { applyIdea, restore } from '@/lib/actions';
import { fmtMin, nf } from '@/lib/calc';
import { activeClocks, forgotten } from '@/lib/clock';
import { haptic } from '@/lib/haptics';
import { ANGLES, firstCards, ideas, nextIdea, type Angle, type Idea, type Ideas as Lists } from '@/lib/ideas';
import { forRegion, live, PRICES } from '@/lib/price';
import { cookStore, planStore, useCook, usePlan } from '@/lib/store';
import { KitArt } from './KitArt';
import { useNow } from './Timers';
import { spring } from './ui';

type Cards = Partial<Record<Angle, Idea>>;
type Before = ReturnType<typeof applyIdea>;
type Applied = Before & { idea: Idea; before: Before };
// Outside the component: a look at Ingredienser and back must not cost the visitor the plan they had. A reload does.
let lastApplied: Applied | null = null;
const today = () => new Date().toLocaleDateString('sv-SE');

/** Ready batches at the top of Välj: one tap fills the plan. Nothing is saved but the plan itself. */
export function Ideas() {
  const plan = usePlan();
  const cook = useCook();
  const [got, setGot] = useState<{ all: Lists; cards: Cards; seen: Partial<Record<Angle, string[]>> } | null>(null);
  const [day, setDay] = useState('');
  const [said, setSaid] = useState('');
  const [applied, setApplied] = useState(lastApplied);
  const mark = (a: Applied | null) => { lastApplied = a; setApplied(a); };
  const list = useRef<HTMLUListElement>(null);

  // Offers expire at midnight, and the app can stay open on the phone overnight.
  useEffect(() => {
    const f = () => setDay(today());
    f();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  // Not on kits or proteins: the ideas don't depend on them. After the first paint, and when a goal slider rests.
  const key = JSON.stringify([plan.goal, plan.boxes, plan.region, plan.vegMode]);
  const shown = got !== null;
  useEffect(() => {
    if (!day) return;
    const id = setTimeout(() => {
      const p = planStore.get();
      const P = forRegion(PRICES, p.region);
      const all = ideas(p, P, live(P, day));
      setGot({ all, cards: firstCards(all), seen: {} });
      setSaid('');
    }, shown ? 300 : 50);
    return () => clearTimeout(id);
  }, [key, day]); // eslint-disable-line react-hooks/exhaustive-deps

  // A clock that rang out half a day ago shows nowhere (Timers.tsx), so it must not block either.
  const clocks = Object.values(activeClocks(cook));
  const now = useNow(clocks.length > 0);
  const busy = clocks.some((c) => !forgotten(c, now));

  if (plan.boxes < 2) return null;

  // Any later edit makes a new plan or cook object: the mark goes, and undo can't overwrite the edit.
  const on = applied && applied.plan === plan && applied.cook === cook ? applied : null;
  const use = (idea: Idea) => {
    if (on?.idea.id === idea.id) return;
    const before = applyIdea(idea.picks);
    // Trying a second card: undo still leads back to the visitor's own plan.
    mark({ idea, before: on ? on.before : before, plan: planStore.get(), cook: cookStore.get() });
  };
  const undo = () => {
    // The button is about to go: leave focus on the card it belonged to.
    (list.current?.querySelector<HTMLElement>('[aria-pressed=true]') ?? list.current?.querySelector('button'))?.focus();
    if (on) restore(on.before);
    mark(null);
  };
  const others = (a: Angle) => ANGLES.flatMap((b) => (b !== a && got?.cards[b]) || []);
  const swap = (a: Angle, idea: Idea) => {
    if (!got) return;
    haptic();
    const seen = [...(got.seen[a] ?? []), idea.id];
    const next = nextIdea(got.all[a], others(a), new Set(seen));
    const card = next ?? nextIdea(got.all[a], others(a), new Set([idea.id])); // all shown: from the top again
    if (!card) return;
    setGot({ ...got, cards: { ...got.cards, [a]: card }, seen: { ...got.seen, [a]: next ? seen : [idea.id] } });
    setSaid(t.ideas.swapped(t.ideas.angle[a], card.picks.map(dish)));
  };

  return (
    <section aria-label={t.ideas.title} aria-busy={!got} className="mb-4 flex flex-col gap-2.5 lg:mb-7 print:hidden">
      <div className="flex flex-col gap-1">
        <h2 className="label">{t.ideas.title}</h2>
        <p className="text-[13px] text-muted [text-wrap:pretty]">{t.ideas.sub(plan.boxes)}</p>
      </div>
      <ul ref={list} className="grid grid-cols-[minmax(0,1fr)] gap-2 lg:grid-cols-3 lg:gap-3">
        {ANGLES.map((a) => {
          const idea = got?.cards[a];
          // Same height before the result and when no idea reaches the goal, so nothing below moves while a slider is dragged.
          if (!idea) return <li key={a} className="flex h-[112px] items-center rounded-xl border border-line-soft px-3 text-[13px] text-muted">{got && t.ideas.none(t.ideas.angle[a])}</li>;
          return (
            <Card key={a} angle={a} idea={idea} on={on?.idea.id === idea.id} busy={busy} onUse={() => use(idea)}
              onSwap={nextIdea(got.all[a], others(a), new Set([idea.id])) ? () => swap(a, idea) : undefined} />
          );
        })}
      </ul>
      {/* One slot for the small print, the timer notice and the chosen batch, so an edit further down never moves the page. */}
      <div className="flex min-h-[72px] flex-col gap-1 text-[13px] text-muted lg:min-h-11 lg:flex-row lg:items-start lg:gap-4">
        <p role="status" className={on ? 'py-1 text-ink' : 'sr-only'}>{on ? t.ideas.chosen(on.idea.picks.map((x) => x.kit.name), plan.boxes) : said}</p>
        {on ? (
          <div className="flex gap-5">
            {!busy && <button onClick={undo} className="hit py-1 underline hover:text-ink">{t.ideas.undo}</button>}
            <Link href="/ingredienser" transitionTypes={['nav-forward']} onClick={() => haptic()} className="hit py-1 font-semibold text-ink">{t.toIngredients} →</Link>
          </div>
        ) : <p className="[text-wrap:pretty]">{busy ? t.ideas.busy : t.ideas.fine}</p>}
      </div>
    </section>
  );
}

const dish = (x: Idea['picks'][number]) => `${x.kit.name} · ${x.protein.name}`;

function Card({ angle, idea, on, busy, onUse, onSwap }: { angle: Angle; idea: Idea; on: boolean; busy: boolean; onUse: () => void; onSwap?: () => void }) {
  const name = t.ideas.angle[angle];
  const fig: Record<Angle, string> = { billig: t.ideas.kr(nf(idea.kr)), snabb: fmtMin(idea.min), kort: t.ideas.rows(idea.rows) };
  return (
    <li className={`flex min-h-[112px] items-center gap-3 rounded-xl border px-3 py-2 transition-colors ${on ? 'border-ink bg-surface' : 'border-line'}`}>
      <span className="relative h-[76px] w-[54px] shrink-0 max-[359px]:hidden">
        {idea.picks.map((x, i) => (
          <span key={x.kit.id} className={`absolute ${i ? 'bottom-0 right-0' : 'left-0 top-0'}`}><KitArt kit={x.kit} size={46} spin={on} /></span>
        ))}
      </span>
      <motion.div key={idea.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={spring} className="flex min-w-0 flex-1 flex-col text-[13px] leading-snug">
        <h3 className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold">{name}<span className="num font-mono text-[13px] font-normal">{fig[angle]}</span></h3>
        {idea.picks.map((x) => <span key={x.kit.id}>{dish(x)}</span>)}
        <span className="num mt-0.5 font-mono text-[11px] text-muted">{ANGLES.filter((a) => a !== angle).map((a) => fig[a].replaceAll(' ', '\u00a0')).join(' · ')}</span>
      </motion.div>
      <div className="flex shrink-0 flex-col">
        <motion.button whileTap={{ scale: 0.94 }} onClick={onUse} disabled={busy} aria-pressed={on} aria-label={t.ideas.useOne(name)}
          className={`h-11 rounded-xl border border-ink px-3 text-sm font-semibold transition-colors disabled:cursor-default disabled:border-line disabled:text-muted ${on ? 'bg-ink text-on-ink' : ''}`}>{t.ideas.use}</motion.button>
        {onSwap && <button onClick={onSwap} aria-label={t.ideas.swapOne(name)} className="h-11 rounded-xl text-[13px] text-muted hover:text-ink">{t.ideas.swap}</button>}
      </div>
    </li>
  );
}
