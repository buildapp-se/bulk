'use client';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { haptic } from '@/lib/haptics';

/** iOS-style segmented control with a sliding pill (shared layoutId per control). `two` = two columns, for four options in a narrow card. `label` names the group for screen readers. */
export function Segmented<T extends string>({ id, value, onChange, options, small, two, label }: {
  id: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, React.ReactNode])[]; small?: boolean; two?: boolean; label?: string;
}) {
  return (
    <div className={`${two ? 'grid grid-cols-2' : 'flex'} gap-0.5 rounded-xl bg-sunken p-[3px]`} role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button
          key={v}
          role="radio"
          aria-checked={v === value}
          onClick={() => { haptic(); onChange(v); }}
          className={`relative flex-1 rounded-lg ${small ? `${two ? 'px-1' : 'px-2'} py-1 text-[13px]` : 'px-3 py-2 text-sm'} font-medium transition-colors ${v === value ? 'text-ink' : 'text-muted'}`}
        >
          {v === value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-lg bg-surface shadow-[0_1px_2px_rgba(35,33,29,.1)]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative">{l}</span>
        </button>
      ))}
    </div>
  );
}

/** `tall`: 36 px with a 44 px hit area, for rows of pills 8 px apart. */
export function Pill({ on, onClick, children, hue, tall }: { on: boolean; onClick: () => void; children: React.ReactNode; hue?: number; tall?: boolean }) {
  return (
    <motion.button
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      aria-pressed={on}
      style={hue !== undefined ? ({ '--hue': hue } as React.CSSProperties) : undefined}
      className={`shrink-0 rounded-full border transition-colors ${tall ? 'hit min-h-9 max-w-full px-3.5 text-[13px]' : 'px-3 py-1 text-[12px]'} ${on ? 'border-ink bg-ink text-on-ink' : 'border-line hover:border-muted'}`}
    >
      {children}
    </motion.button>
  );
}

/** Two taps for something that can't be undone: the first arms it for 3 s, so a stray tap never wipes anything. */
export function useArmed(run: () => void): [armed: boolean, tap: () => void] {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(id);
  }, [armed]);
  return [armed, () => { if (armed) run(); else haptic(); setArmed(!armed); }];
}

export const spring = { type: 'spring', stiffness: 380, damping: 32 } as const;
export const stagger = {
  parent: { hidden: {}, show: { transition: { staggerChildren: 0.035 } } },
  child: { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: spring } },
} as const;
