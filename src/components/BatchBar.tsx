'use client';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { t } from '@/i18n/sv';
import { fmtMin } from '@/lib/calc';
import { haptic } from '@/lib/haptics';
import { useBatch, useBatchPrice } from '@/lib/useBatch';
import { BatchPrice } from './BatchPanel';
import { spring } from './ui';

/**
 * Where Din batch is not beside the choices (below lg): what the batch costs and how long it takes, at the bottom of the
 * screen until Din batch itself is in view. Not on a phone on its side, the bar would take a fifth of the height.
 */
export function BatchBar() {
  const { calcs, sched } = useBatch();
  const price = useBatchPrice(calcs);
  const [away, setAway] = useState(false); // false until measured: nothing in the static export
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    io.observe(document.getElementById('din-batch')!);
    return () => io.disconnect();
  }, []);
  const go = () => {
    haptic();
    const el = document.getElementById('din-batch')!;
    el.focus({ preventScroll: true }); // the bar is about to go, focus with it
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };
  return (
    <AnimatePresence>
      {away && price && (
        <motion.div id="batch-bar" initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={spring}
          className="fixed inset-x-0 bottom-0 z-20 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] sm:px-5 lg:hidden print:hidden [@media(max-height:480px)]:hidden">
          <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-ink py-2 pl-4 pr-2 text-on-ink shadow-[0_8px_30px_rgba(35,33,29,.25)]">
            <button onClick={go} className="flex min-h-11 min-w-0 flex-col justify-center text-left leading-tight">
              <BatchPrice price={price} className="font-semibold" />
              <span className="font-mono text-[12px] opacity-80">ca {fmtMin(sched.total)}</span>
              <span className="sr-only">{t.toBatch}</span>
            </button>
            <Link href="/ingredienser" transitionTypes={['nav-forward']} onClick={() => haptic()}
              className="flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl bg-surface px-3.5 text-sm font-semibold text-ink"><span>{t.toIngredients}</span><span aria-hidden>→</span></Link>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
