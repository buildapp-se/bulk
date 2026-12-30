'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { t } from '@/i18n/sv';
import { setHaveGood } from '@/lib/actions';
import { goods, type Good } from '@/lib/tobuy';
import { Pill, spring } from './ui';

const TOP = 12, HITS = 8;

/** Har hemma on Välj, before the kits are chosen. The same ticks as on Ingredienser. `home`: ids of the goods at home. */
export function HomeGoods({ home }: { home: ReadonlySet<string> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-line">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="home-goods" className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left">
        <span className="font-semibold">{t.kits.home.title}</span>
        {home.size > 0 && <span className="num font-mono text-[12px] text-muted">{t.kits.home.n(home.size)}</span>}
        <motion.svg viewBox="0 0 16 16" className="ml-auto h-4 w-4 shrink-0 text-muted" aria-hidden initial={false} animate={{ rotate: open ? 180 : 0 }} transition={spring}>
          <path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </motion.svg>
      </button>
      <div id="home-goods">
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
              <Panel home={home} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Panel({ home }: { home: ReadonlySet<string> }) {
  const [q, setQ] = useState('');
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set()); // unticked here stays in place until the panel closes
  const all = [...goods().values()];
  const find = q.trim().toLowerCase();
  const starts = (g: Good) => g.name.toLowerCase().startsWith(find);
  const found = find ? all.filter((g) => g.name.toLowerCase().includes(find)).sort((a, b) => +starts(b) - +starts(a)) : [];
  const hits = found.slice(0, HITS);
  // Under the search field, so a tapped match never moves: it joins these once the search is cleared.
  const others = all.slice(TOP).filter((g) => (home.has(g.id) || touched.has(g.id)) && !hits.includes(g));
  const chips = (label: string, xs: readonly Good[]) => (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {xs.map((g) => (
        <Pill key={g.id} tall on={home.has(g.id)} onClick={() => { setTouched(new Set([...touched, g.id])); setHaveGood(g.keys, !home.has(g.id)); }}>{g.name}</Pill>
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-3 px-3 pb-3 pt-1">
      {chips(t.kits.home.common, all.slice(0, TOP))}
      {/* 16 px text: iOS zooms in on a smaller field. */}
      <label className="flex h-11 items-center gap-3 rounded-xl border border-line bg-surface px-3 focus-within:ring-2 focus-within:ring-ink">
        <span className="shrink-0 text-[13px] text-muted">{t.kits.home.search}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" enterKeyHint="search" className="h-full min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:grayscale" />
      </label>
      {hits.length > 0 && chips(t.kits.home.search, hits)}
      <p role="status" className={find && (!hits.length || found.length > HITS) ? 'text-[13px] text-muted' : 'sr-only'}>{find && (hits.length ? t.kits.home.found(found.length, HITS) : t.kits.home.none)}</p>
      {others.length > 0 && chips(t.kits.home.others, others)}
      <p className="text-[12px] text-muted [text-wrap:pretty]">{t.kits.home.saved}</p>
    </div>
  );
}
