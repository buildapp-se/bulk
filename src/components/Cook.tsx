'use client';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { t } from '@/i18n/sv';
import { eatPerDay, FRIDGE_DAYS, fmtMin, isLong, LAX_DAYS, recipes, storage, type Step, type StepLine } from '@/lib/calc';
import { activeClocks, addDays, afterTick, fmtAt, fmtAtStr, ics, leftMs, MIN, forgotten, ringing, running, staleCook, zeroAt, type Clock } from '@/lib/clock';
import { useBatch } from '@/lib/useBatch';
import { cookStore, setCook, setWalk, useCook, useWalk } from '@/lib/store';
import { restartCook } from '@/lib/actions';
import { dueIn, nextStep, shownStep, stepAfter } from '@/lib/walk';
import { haptic } from '@/lib/haptics';
import { BoxCount, Check } from './Pickers';
import { ShoppingList } from './Ingredients';
import { Segmented, spring, useArmed } from './ui';
import { ClockPanel, Digits, clocks, useNow } from './Timers';

const TRACK_COLOR: Record<string, string> = { prep: 'var(--muted)', ugn: 'var(--f)', spis: 'var(--c)', sousvide: 'oklch(0.62 0.1 240)', form: 'oklch(0.55 0.1 30)', klar: 'var(--p)' };

/** Screen Wake Lock while `on` (re-acquired when the tab becomes visible again, since the browser drops it on hide). */
function useWakeLock(on: boolean) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    const get = async () => { try { lock = await navigator.wakeLock.request('screen'); if (!dead) setHeld(true); lock.addEventListener('release', () => setHeld(false)); } catch { setHeld(false); } };
    const vis = () => document.visibilityState === 'visible' && get();
    get();
    document.addEventListener('visibilitychange', vis);
    return () => { dead = true; document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}); setHeld(false); };
  }, [on]);
  return held;
}

export function Cook() {
  const { sched, calcs, incomplete } = useBatch();
  // No complete box: the schedule would be only the generic steps (heat the oven, take it all out) for nothing.
  if (!calcs.some((c) => !c.missing.length)) return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-3">
      <h1 className="text-[clamp(26px,5vw,38px)] font-semibold tracking-[-0.03em]">{t.cook.title}</h1>
      <p className="text-muted">{t.cook.nothing}</p>
      <Link href="/" transitionTypes={['nav-back']} className="hit self-start text-[13px] text-warn underline">{incomplete.length ? t.missing(incomplete.length) : t.notFound.home}</Link>
    </div>
  );
  return <CookPlan sched={sched} incomplete={incomplete.length} />;
}

function CookPlan({ sched, incomplete }: { sched: ReturnType<typeof useBatch>['sched']; incomplete: number }) {
  const cook = useCook();
  const walk = useWalk();
  const { shop } = useBatch();
  const now = useNow(true); // the clock at the top ticks whether or not a timer runs
  const awake = useWakeLock(true); // whole cooking view: phones must not lock mid-recipe, timer or not
  const [blocked, setBlocked] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | 'na'>('na');
  useEffect(() => { setPerm(typeof Notification === 'undefined' ? 'na' : Notification.permission); }, []);

  const steps = sched.steps;
  const doneN = steps.filter((s) => cook.done[s.id]).length;
  const next = nextStep(steps, cook);
  const shown = shownStep(steps, cook, null, now);

  // Clock times. A running timer (least time left; rung ones may be stale) pins minute 0 live, so pause and ±1 move the
  // schedule; after that the time stored when a timer started; before any timer, "start now" or "klart kl".
  const first = Math.min(...steps.map((s) => s.t));
  const last = Math.max(...steps.map((s) => s.t + s.dur));
  const anchor = steps.filter((s) => cook.clocks[s.id] && !cook.done[s.id] && running(cook.clocks[s.id]) && !ringing(cook.clocks[s.id], now))
    .sort((a, b) => leftMs(cook.clocks[a.id], now) - leftMs(cook.clocks[b.id], now))[0];
  const live = anchor ? now + leftMs(cook.clocks[anchor.id], now) - (anchor.t + anchor.dur) * MIN : null;
  const pinned = live ?? cook.at;
  const zero = zeroAt(first, last, now, pinned, cook.ready);
  const at = (m: number) => zero + m * MIN;
  const end = at(last);
  // Day words are relative to the day the short session starts, so an evening batch that ends after midnight
  // only marks the steps after midnight, and an overnight sous vide marks only itself.
  const ref = at(Math.min(...steps.filter((s) => !isLong(s)).map((s) => s.t)));
  const late = pinned === null && !!cook.ready && at(first) < now;
  const stale = staleCook(cook, now);
  // Default "klart kl": the next half hour after the schedule would end if started now.
  const suggest = () => fmtAt(Math.ceil((now + (last - first) * MIN) / (30 * MIN)) * 30 * MIN, now).time;

  const toggleDone = (s: Step) => {
    haptic(cook.done[s.id] ? 6 : 14);
    setCook((c) => {
      const undo = !!c.done[s.id];
      // Un-ticking a fully ticked step also clears its row ticks, so it doesn't sit there ticked but open. Half done, they stay.
      const sub = undo && (s.rows ?? []).every((r, i) => c.sub[rowKey(s, i, r)]) ? Object.fromEntries(Object.entries(c.sub).filter(([k]) => !k.startsWith(`${s.id}:`))) : c.sub;
      return { ...c, done: { ...c.done, [s.id]: !undo }, clocks: afterTick(c.clocks, s.id, Date.now()), sub, last: Date.now() };
    });
  };
  // Ticking the last row of a step ticks the step (which folds it); un-ticking a row reopens it. Not a step with a timer
  // when stepping through: the view would move on from the tomato base before anyone started its clock.
  const toggleSub = (s: Step, key: string, stepping = false) => {
    haptic(cook.sub[key] ? 6 : 10);
    setCook((c) => {
      const sub = { ...c.sub, [key]: !c.sub[key] };
      const all = (s.rows ?? []).every((r, i) => sub[rowKey(s, i, r)]) && !(stepping && timed(s) && !c.done[s.id]);
      return { ...c, sub, clocks: all || c.done[s.id] ? afterTick(c.clocks, s.id, Date.now()) : c.clocks, done: { ...c.done, [s.id]: all }, last: Date.now() };
    });
  };

  const lateText = t.cook.late(fmtAtStr(now + (last - first) * MIN, now));
  // Progress left from an earlier cooking day: offer a clean start instead of wiping it behind the user's back.
  const staleNote = stale && cook.last !== null && (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg px-4 py-3 text-[13px] print:hidden">
      <span className="text-muted">{t.cook.stale(new Date(cook.last).toLocaleString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span>
      <button className="rounded-full bg-ink px-3 py-1.5 font-semibold text-on-ink" onClick={restartCook}>{t.cook.restart}</button>
    </div>
  );

  // Leaving the step view puts keyboard and screen reader at the top of the list; its own button is gone.
  const tapped = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const show = (on: boolean) => { haptic(); tapped.current = true; setWalk({ on, step: null }); };
  useEffect(() => { if (tapped.current && !walk.on) { scrollTo(0, 0); title.current?.focus({ preventScroll: true }); } }, [walk.on]);

  return (
    <div className="mx-auto max-w-[760px]">
    {walk.on && (
      <Walk steps={steps} id={walk.step} opened={tapped} now={now} doneN={doneN} at={at} fixed={pinned !== null || !!cook.ready} late={now > 0 && late ? lateText : null} notice={staleNote}
        onDone={toggleDone} onTick={(s, k) => { toggleSub(s, k, true); if (cookStore.get().done[s.id]) setWalk((w) => ({ ...w, step: null })); }} onClose={() => show(false)} />
    )}
    {/* Hidden, not gone, while stepping: paper still gets the shopping list and every step. */}
    <div className={`flex-col gap-7 ${walk.on ? 'hidden print:flex' : 'flex'}`}>
      {/* Only on paper: the shopping list on its own first page, then the steps. */}
      <div className="hidden break-after-page print:block"><ShoppingList shop={shop} /></div>
      <div className="flex flex-col gap-1.5">
        <h1 ref={title} tabIndex={-1} className="text-[clamp(26px,5vw,38px)] font-semibold tracking-[-0.03em] outline-none">{t.cook.title}</h1>
        <p className="text-muted">{t.cook.summary(sched.trays, fmtMin(sched.total))}</p>
        <button onClick={() => window.print()} className="hit self-start text-[13px] underline">{t.print}</button>
        {sched.warnings.map((w) => <p key={w} className="text-[13px] text-warn">{w}</p>)}
        {incomplete > 0 && <Link href="/" transitionTypes={['nav-back']} className="text-[13px] text-warn underline">{t.missing(incomplete)}</Link>}
      </div>
      {shown && (
        <button onClick={() => show(true)} className="min-h-14 w-full rounded-2xl bg-ink px-5 py-3 text-[17px] font-semibold text-on-ink print:hidden">
          {doneN > 0 || Object.keys(activeClocks(cook)).length > 0 ? t.cook.walk.resume(steps.indexOf(shown) + 1, steps.length) : t.cook.walk.open}
        </button>
      )}
      <div className="flex flex-col gap-2 print:hidden"><div className="label">{t.sec.boxes}</div><BoxCount /></div>

      {/* Hidden, not absent, until the clock is known (server and hydration render now = 0): mounting it after
          hydration pushed the page down 121 px (CLS 0,055 at 390 px). No times in it before then: the export formats
          now = 0 in the builder's time zone (UTC on Actions), the browser in its own, and React threw #418. */}
      <div aria-hidden={now === 0 || undefined} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 print:hidden ${now === 0 ? 'invisible' : ''}`}>
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[34px] font-semibold leading-none tabular-nums"><span className="sr-only">{t.cook.nowLabel} </span>{now ? fmtAt(now, now).time : '--:--'}</span>
            <span className={`text-[13px] ${late ? 'text-warn' : 'text-muted'}`}>
              {!now ? t.cook.plan('--:--', '--:--') : late ? lateText : t.cook.plan(fmtAtStr(at(first), now), fmtAtStr(end, now))}
              {pinned !== null && ` · ${t.cook.follows}`}
            </span>
          </div>
          {pinned === null && (
            <div className="flex items-center gap-2">
              <Segmented id="anchor" small value={cook.ready ? 'ready' : 'now'} onChange={(v) => setCook((c) => ({ ...c, ready: v === 'ready' ? suggest() : null }))}
                options={[['now', <span key="n" className="whitespace-nowrap">{t.cook.startNow}</span>], ['ready', <span key="r" className="whitespace-nowrap">{t.cook.readyAt}</span>]] as const} />
              {cook.ready && (
                <input type="time" value={cook.ready} aria-label={t.cook.readyAt} onChange={(e) => { const v = e.target.value; if (v) setCook((c) => ({ ...c, ready: v })); }}
                  className="h-9 rounded-lg border border-line bg-bg px-2 font-mono text-[14px]" />
              )}
            </div>
          )}
      </div>

      <div className="flex flex-col gap-2 print:hidden">
        <div className="flex items-center justify-between text-[13px] text-muted">
          <span>{t.cook.progress(doneN, steps.length)}</span>
          <div className="flex items-center gap-3">
            {awake && <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[color:var(--p)]" />{t.cook.awake}</span>}
            {perm !== 'na' && perm !== 'granted' && (
              <button className="hit underline" onClick={async () => { const r = await Notification.requestPermission(); setPerm(r); setBlocked(r === 'denied'); }} title={t.cook.notifyHint}>{t.cook.notify}</button>
            )}
            <Reset />
          </div>
        </div>
        {/* A blocked permission never asks again: the button did nothing, tap after tap. */}
        <p role="status" className="text-[13px] text-warn empty:hidden">{blocked && t.cook.notifyBlocked}</p>
        <Bar done={doneN} of={steps.length} />
      </div>

      {staleNote}

      <Timeline steps={steps} clocks={cook.clocks} done={cook.done} now={now} nowT={live === null ? null : (now - live) / MIN} at={at} ref={ref} />

      <div className="flex flex-col">
        {steps.map((s) => (
          <StepRow key={s.id} s={s} when={now > 0 ? fmtAt(at(s.t), now, ref) : null} isNext={s.id === next?.id} done={!!cook.done[s.id]} c={cook.clocks[s.id]} now={now} onDone={() => toggleDone(s)}
            ticked={cook.sub} onTick={(k) => toggleSub(s, k)} />
        ))}
      </div>

      <Recipes />
      <Labels />
      <p className="text-[12px] text-muted">{t.cook.disclaimer}</p>
    </div>
    </div>
  );
}

const timed = (s: Step) => !!s.what && s.dur > 0;

function Bar({ done, of }: { done: number; of: number }) {
  return (
    <div className="h-1 overflow-hidden rounded-full bg-line">
      <motion.div className="h-full bg-ink" initial={false} animate={{ width: `${(done / Math.max(1, of)) * 100}%` }} transition={spring} />
    </div>
  );
}

/** Where a step happens, in its colour. Darkened: white text needs 4.5:1; the timeline bars keep the pure colour. */
function Track({ s, className = 'text-[10px]' }: { s: Step; className?: string }) {
  return <span className={`rounded-full px-2 py-0.5 font-mono text-white ${className}`} style={{ background: `color-mix(in oklab, ${TRACK_COLOR[s.track]}, black 20%)` }}>{t.cook.tracks[s.track]}{s.temp ? ` · ${s.temp} °C` : ''}</span>;
}

/**
 * One step at a time in large text, for a phone on the counter. Replaces the list on screen (no overlay), so the header
 * with its timers stays. Which step: walk.ts. Every action goes back to following the next step, so a skipped one returns.
 */
function Walk({ steps, id, opened, now, doneN, at, fixed, late, notice, onDone, onTick, onClose }: {
  steps: Step[]; id: string | null; opened: React.RefObject<boolean>; now: number; doneN: number; at: (m: number) => number; fixed: boolean; late: string | null; notice: React.ReactNode;
  onDone: (s: Step) => void; onTick: (s: Step, key: string) => void; onClose: () => void;
}) {
  const cook = useCook();
  const s = shownStep(steps, cook, id, now);
  const go = (step: string | null) => setWalk((w) => ({ ...w, step }));
  const title = useRef<HTMLHeadingElement>(null);
  const loaded = useRef(false);
  // A new step starts at its title, for the eye, the keyboard and the screen reader. Not when the page loads into this view.
  useEffect(() => {
    if (loaded.current || opened.current) { scrollTo(0, 0); title.current?.focus({ preventScroll: true }); }
    loaded.current = true;
  }, [s?.id, opened]);
  const rings = steps.filter((x) => { const c = cook.clocks[x.id]; return x.id !== s?.id && c && !cook.done[x.id] && ringing(c, now) && !forgotten(c, now); })
    .sort((a, b) => leftMs(cook.clocks[a.id], now) - leftMs(cook.clocks[b.id], now));
  const done = !!s && !!cook.done[s.id];
  const c = s && !done ? cook.clocks[s.id] : undefined;
  // Acknowledging, stopping or undoing removes the very button that had focus.
  const controls = `${rings.map((x) => x.id)} ${done} ${!!c}`;
  const had = useRef(controls);
  useEffect(() => { if (had.current !== controls && document.activeElement === document.body) title.current?.focus({ preventScroll: true }); had.current = controls; }, [controls]);
  // The big button stays put while the step under it changes: a double tap must not start or tick the next one too.
  const tapAt = useRef(-1e9);
  const once = (f: () => void) => (e: React.MouseEvent) => { if (e.timeStamp - tapAt.current > 400) { tapAt.current = e.timeStamp; f(); } };

  const i = s ? steps.indexOf(s) : steps.length;
  const top = (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3 text-[15px] text-muted">
          <span>{s ? t.cook.walk.step(i + 1, steps.length) : t.cook.progress(doneN, steps.length)}</span>
          <button onClick={onClose} className="hit underline">{t.cook.walk.list}</button>
        </div>
        <Bar done={doneN} of={steps.length} />
      </div>
      {notice}
      {/* One alarm at a time, the first that rang, so the step under it stays in sight. The dock has them all. */}
      {rings.slice(0, 1).map((x) => <ClockPanel key={x.id} s={x} c={cook.clocks[x.id]} now={now} />)}
    </>
  );
  const h1 = 'text-[clamp(28px,8vw,44px)] font-semibold leading-[1.08] tracking-[-0.03em] outline-none [text-wrap:balance]';
  if (!s) return (
    <div className="-mt-3 flex flex-col gap-5 print:hidden">
      {top}
      <div className="flex flex-col gap-2.5">
        <h1 ref={title} tabIndex={-1} className={h1}>{t.cook.walk.allDone}</h1>
        <p className="text-[18px] [text-wrap:pretty]">{steps.find((x) => x.id === 'store')?.details}</p>
      </div>
      <Labels />
    </div>
  );

  const ahead = dueIn(at(s.t), now, fixed);
  const min = Math.ceil(ahead / MIN);
  const clock = (ms: number) => { const x = fmtAt(ms, now); return x.day ? `${x.day} ${x.time}` : t.cook.walk.at(x.time); };
  const after = stepAfter(steps, cook, s.id);
  // Where following leads. Itself = only this clock is left: then the button ticks it, or it would do nothing.
  const stuck = c && shownStep(steps, cook, null, now)?.id === s.id;
  const finish = () => { onDone(s); go(null); };
  // Potatoes in on the oven's own clock: the rest is due from now, as after Starta, or the chicken read "Nu" at once.
  const noTimer = () => { finish(); setCook((x) => ({ ...x, at: x.at ?? now - s.t * MIN })); };
  const [label, act] = done || (c && !stuck) ? [t.cook.walk.next, () => { haptic(); go(null); }]
    : timed(s) && !c ? [t.cook.walk.start(fmtMin(s.dur)), () => { clocks.start(s); go(null); }]
    : [after ? t.cook.walk.done : t.cook.walk.last, finish];
  const side = 'min-h-11 rounded-full px-3 text-[15px] font-medium underline-offset-4 hover:underline disabled:text-muted disabled:opacity-45 disabled:hover:no-underline';
  return (
    // The page's own bottom padding would lift the bar off the screen's edge at the end of a long step.
    <div className="-mt-3 -mb-28 flex min-h-[calc(100dvh-7.5rem)] flex-col gap-5 sm:min-h-[calc(100dvh-5rem)] print:hidden">
      {top}
      <div className="flex flex-col gap-2.5">
        <p id="walk-when" className="font-mono text-[20px] font-medium">{done ? t.cook.done : c ? t.cook.walk.going : now === 0 || !ahead ? t.cook.walk.now : min < 60 ? t.cook.walk.in(min, clock(at(s.t))) : clock(at(s.t))}</p>
        {late && <p className="text-[15px] text-warn">{late}</p>}
        <h1 ref={title} tabIndex={-1} aria-describedby="walk-when" className={h1}>{s.title}</h1>
        <p className="flex flex-wrap items-center gap-2.5">{s.track !== 'klar' && <Track s={s} className="text-[14px]" />}{/* its label, Klart, would read as ticked */}{s.dur > 0 && <span className="font-mono text-[15px] text-muted">{fmtMin(s.dur)}</span>}</p>
      </div>
      {c && <ClockPanel s={s} c={c} now={now} />}
      {s.rows && <Lines big rows={s.rows} keyOf={(n, r) => rowKey(s, n, r)} ticked={cook.sub} onTick={(k) => onTick(s, k)} />}
      {s.details && <p className="text-[18px] [text-wrap:pretty]">{s.details}</p>}
      {after && <p className="text-[15px] text-muted">{t.cook.walk.then(after.title, dueIn(at(after.t), now, fixed) ? clock(at(after.t)) : '')}</p>}
      <div role="group" aria-label={t.cook.walk.bar} className="sticky bottom-0 z-10 [@media(max-height:480px)]:static -mx-4 mt-auto flex flex-col gap-1 border-t border-line bg-bg px-4 pt-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:mx-0 sm:px-0">
        <button onClick={once(act)} className="min-h-14 w-full rounded-2xl bg-ink px-5 py-3 text-[19px] font-semibold text-on-ink">{label}</button>
        <div className="flex flex-wrap items-center justify-between gap-x-1">
          <button className={side} disabled={i === 0} onClick={() => { haptic(); go(steps[i - 1].id); }}>{t.cook.walk.back}</button>
          {done ? <button className={side} onClick={() => { onDone(s); go(s.id); }}>{t.cook.walk.undo}</button>
            : timed(s) && !c && <button className={side} onClick={once(noTimer)}>{t.cook.walk.noTimer}</button>}
          <button className={side} disabled={i === steps.length - 1} onClick={() => { haptic(); go(steps[i + 1].id); }}>{t.cook.walk.ahead}</button>
        </div>
      </div>
    </div>
  );
}

/** Clears every tick and running timer, a thumb's width from Aviseringar: two taps, as Rensa allt. */
function Reset() {
  const [armed, tap] = useArmed(restartCook);
  return <button className={`hit underline ${armed ? 'font-semibold text-warn' : ''}`} onClick={tap}>{armed ? t.cook.resetAsk : t.cook.reset}</button>;
}

const rowKey = (s: Step, i: number, r: StepLine) => `${s.id}:${i}:${r.name}`;

function StepRow({ s, when, isNext, done, c, now, onDone, ticked, onTick }: {
  s: Step; when: { day: string; time: string } | null; isNext: boolean; done: boolean; c?: Clock; now: number; onDone: () => void; ticked: Record<string, boolean>; onTick: (key: string) => void;
}) {
  // Done steps fold to their title so the list shrinks as you cook; tapping a folded step peeks inside.
  const [peek, setPeek] = useState(false);
  useEffect(() => { if (!done) setPeek(false); }, [done]);
  const open = !done || peek;
  const tap = () => (done ? setPeek((p) => !p) : onDone());
  const body = (
    <>
      {s.rows && <Lines rows={s.rows} keyOf={(i, r) => rowKey(s, i, r)} ticked={ticked} onTick={onTick} />}
      {s.details && <span className={`text-sm text-muted [text-wrap:pretty] ${s.rows ? 'mt-1.5' : ''}`}>{s.details}</span>}
    </>
  );
  return (
    // Open row: tap ticks it done. Folded row: tap opens/closes it. The checkbox always toggles done.
    <motion.div layout transition={spring} id={`step-${s.id}`}
      tabIndex={0} onClick={tap} aria-expanded={done ? open : undefined}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tap(); } }}
      whileTap={{ scale: 0.99 }}
      className={`relative grid scroll-mt-40 cursor-pointer select-none grid-cols-[64px_28px_minmax(0,1fr)_auto] items-start gap-3 border-b border-line outline-none transition-[padding] focus-visible:ring-2 focus-visible:ring-ink ${open ? 'py-4' : 'py-2.5'}`}>
      {isNext && <motion.span layoutId="next-glow" className="absolute -inset-x-3 inset-y-1 -z-10 rounded-2xl bg-surface ring-1 ring-line" transition={spring} />}
      <span className="flex flex-col pt-1 font-mono text-xs text-muted">
        {when?.day && <span className="text-[10px]">{when.day}</span>}
        <span>{when?.time}</span>
      </span>
      <button role="checkbox" aria-checked={done} aria-label={s.title} className="-m-2 p-2 pt-2.5"
        onClick={(e) => { e.stopPropagation(); onDone(); }} onKeyDown={(e) => e.stopPropagation()}>
        <Check on={done} />
      </button>
      <span className={`flex flex-col gap-1 transition-colors print:text-ink print:transition-none ${done ? 'text-muted' : ''}`}>
        <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span className="relative text-base font-semibold">
            {s.title}
            <motion.span className="absolute inset-x-0 top-1/2 h-px origin-left bg-ink" initial={false} animate={{ scaleX: done ? 1 : 0 }} transition={spring} />
          </span>
          <Track s={s} />
          {s.dur > 0 && <span className="font-mono text-[11px] text-muted">{fmtMin(s.dur)}</span>}
        </span>
        <AnimatePresence initial={false}>
          {open && (s.rows || s.details) && (
            <motion.span key="body" className="flex flex-col gap-1 overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring}>
              {body}
            </motion.span>
          )}
        </AnimatePresence>
        {/* A folded (done) step is not in the page, so paper gets its own copy: the printout shows every step in full. */}
        {!open && (s.rows || s.details) && <span className="hidden flex-col gap-1 print:flex">{body}</span>}
      </span>
      {timed(s) && !done && !c ? (
        <motion.button whileTap={{ scale: 0.92 }} onClick={(e) => { e.stopPropagation(); clocks.start(s); }} onKeyDown={(e) => e.stopPropagation()}
          aria-label={`${t.cook.start}: ${s.what}`}
          className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full bg-ink text-[13px] font-semibold text-on-ink sm:px-4">
          <span aria-hidden>▶</span><span className="hidden sm:inline">{t.cook.start}</span>
        </motion.button>
      ) : <span />}
      <AnimatePresence initial={false}>
        {c && !done && (
          <motion.div key="clock" className="col-span-4 cursor-default overflow-hidden print:hidden" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring}>
            <ClockPanel s={s} c={c} now={now} />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** A step's list, each row tickable: ingredient amounts as a tight table, kits as blocks with twist and tip. `big` = the step view, read from the counter. */
function Lines({ rows, keyOf, ticked, onTick, big }: { big?: boolean; rows: StepLine[]; keyOf: (i: number, r: StepLine) => string; ticked: Record<string, boolean>; onTick: (key: string) => void }) {
  const kits = rows.some((r) => r.sub || r.note);
  return (
    <span className={`mt-1 flex flex-col ${kits ? 'gap-2' : 'gap-0'}`}>
      {rows.map((r, i) => {
        const k = keyOf(i, r);
        const on = !!ticked[k];
        return (
          <button key={k} role="checkbox" aria-checked={on} onClick={(e) => { e.stopPropagation(); onTick(k); }} onKeyDown={(e) => e.stopPropagation()}
            className={`-mx-2 grid grid-cols-[20px_minmax(0,1fr)] rounded-lg px-2 text-left ${big ? 'min-h-12 gap-x-3.5 py-2.5 hover:bg-surface' : 'gap-x-2.5 py-1 hover:bg-bg'}`}
            style={r.hue !== undefined ? ({ '--hue': r.hue } as React.CSSProperties) : undefined}>
            <span className="pt-0.5"><Check on={on} /></span>
            <span className={`flex flex-col gap-0.5 transition-colors ${on ? 'text-muted' : ''}`}>
              <span className={`flex flex-wrap items-baseline gap-x-2 ${big ? 'text-[18px]' : 'text-sm'}`}>
                {r.hue !== undefined && <span className="kit-bg h-2 w-2 shrink-0 translate-y-[-1px] rounded-sm" />}
                <span className={`${kits ? 'font-semibold' : ''} ${on ? 'line-through' : ''}`}>{r.name}</span>
                <span className={`ml-auto whitespace-nowrap font-mono ${big ? '' : 'text-[12px] text-muted'}`}>{r.right}</span>
              </span>
              {r.sub && <span className={big ? 'text-[18px]' : 'text-sm text-muted'}>{r.sub}</span>}
              {r.note && <span className={`${big ? 'text-[16px]' : 'text-[12px]'} text-muted [text-wrap:pretty]`}>{r.note}</span>}
            </span>
          </button>
        );
      })}
    </span>
  );
}

/** Start time over its day word, for the narrow right-hand column. */
function When({ w }: { w: { day: string; time: string } }) {
  return <span className="flex flex-col items-end font-mono font-normal leading-tight text-muted">{w.day && <span className="text-[9px]">{w.day}</span>}<span>{w.time}</span></span>;
}

function Timeline({ steps: all, clocks: cl, done, now, nowT, at, ref }: {
  steps: Step[]; clocks: Record<string, Clock>; done: Record<string, boolean>; now: number; nowT: number | null; at: (m: number) => number; ref: number;
}) {
  // Long jobs get their own full-width rows on their own scale, so they don't squash the short steps' axis.
  const long = all.filter(isLong);
  const steps = all.filter((s) => !isLong(s));
  const t0 = Math.min(...steps.map((s) => s.t));
  const t1 = Math.max(...steps.map((s) => s.t + Math.max(s.dur, 5)));
  const span = Math.max(1, t1 - t0);
  const x = (v: number) => ((v - t0) / span) * 100;
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  // Share of a step that has passed: its own clock if it has one, else the now line. Done = all of it.
  const passed = (s: Step) => {
    if (done[s.id]) return 1;
    const c = cl[s.id];
    if (c && s.dur) return clamp01(1 - leftMs(c, now) / (s.dur * MIN));
    if (nowT !== null) return s.dur ? clamp01((nowT - s.t) / s.dur) : nowT >= s.t ? 1 : 0;
    return 0;
  };
  // Axis ticks on whole clock times, at most ~4 so they fit at 390 px.
  const tickStep = [15, 30, 60, 120, 180].find((m) => span / m <= 4) ?? 240;
  const ticks: number[] = [];
  if (now > 0) for (let v = Math.ceil(at(t0) / (tickStep * MIN)) * tickStep * MIN; v <= at(t1); v += tickStep * MIN) ticks.push(v);
  const reduce = useReducedMotion();
  const cols = 'grid-cols-[minmax(0,7rem)_1fr_3.25rem_1.75rem] sm:grid-cols-[minmax(0,12rem)_1fr_3.5rem_1.75rem]';
  const jump = (s: Step) => document.getElementById(`step-${s.id}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  const right = (s: Step) => {
    const c = cl[s.id];
    if (c && !done[s.id]) return ringing(c, now)
      ? <motion.span className="font-mono" animate={reduce ? undefined : { opacity: [1, 0.3, 1] }} transition={{ repeat: Infinity, duration: 1 }}>{t.cook.done}</motion.span>
      : <Digits ms={leftMs(c, now)} className={running(c) ? '' : 'text-muted'} />;
    return now > 0 ? <When w={fmtAt(at(s.t), now, ref)} /> : null;
  };
  // Start a step's timer straight from the overview; same clock as the list's button.
  const play = (s: Step) => (s.what && s.dur > 0 && !done[s.id] && !cl[s.id]
    ? <motion.button whileTap={{ scale: 0.9 }} aria-label={`${t.cook.start}: ${s.what}`} onClick={(e) => { e.stopPropagation(); clocks.start(s); }} onKeyDown={(e) => e.stopPropagation()}
        className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[9px] text-on-ink"><span aria-hidden>▶</span></motion.button>
    : <span />);
  // The whole row jumps to its step on click, but only the title is the button (keyboard, screen reader): its click
  // bubbles to the row. A row with role=button around the play button is nested-interactive (WCAG 4.1.2).
  const title = (s: Step) => (
    <button className={`min-h-6 truncate rounded text-left text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ink ${done[s.id] ? 'text-muted line-through' : ''}`}>{s.title}</button>
  );
  // A long step as a calendar file, made in the browser: the phone's calendar rings even when this page sleeps.
  const toCalendar = (s: Step) => {
    const url = URL.createObjectURL(new Blob([ics(s.id, s.title, t.cook.notifDone(s.what ?? s.title), at(s.t), at(s.t + s.dur), now)], { type: 'text/calendar' }));
    Object.assign(document.createElement('a'), { href: url, download: `bulk-${s.id}.ics` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const fade = (p: number) => (
    // Time that has gone loses its colour; what is left stays full.
    <motion.span className="absolute inset-y-0 left-0 bg-surface/70" initial={false} animate={{ width: `${p * 100}%` }} transition={{ type: 'tween', duration: 0.9, ease: 'linear' }} />
  );
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4 print:hidden">
      <div className="label mb-1">{t.cook.live}</div>
      {long.map((s) => (
        <div key={s.id} onClick={() => jump(s)} className={`grid ${cols} cursor-pointer items-start gap-2 rounded-md pb-1 text-left hover:bg-bg`}>
          {title(s)}
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="relative mt-0.5 h-4 overflow-hidden rounded" style={{ background: TRACK_COLOR[s.track] }}>{fade(passed(s))}</span>
            {now > 0 && <span className="truncate font-mono text-[10px] text-muted">{fmtAtStr(at(s.t), now, ref)} → {fmtAtStr(at(s.t + s.dur), now, ref)} · {fmtMin(s.dur)}</span>}
            {now > 0 && !done[s.id] && <button onClick={(e) => { e.stopPropagation(); toCalendar(s); }} onKeyDown={(e) => e.stopPropagation()} className="min-h-6 self-start text-[11px] text-muted underline">{t.cook.calendar}</button>}
          </span>
          <span className="text-right text-[12px] font-semibold">{right(s)}</span>
          {play(s)}
        </div>
      ))}
      {long.length > 0 && <div className="my-1 h-px bg-line" />}
      {steps.map((s, i) => (
        // Each row jumps to its step in the list below.
        <div key={s.id} onClick={() => jump(s)} className={`grid ${cols} cursor-pointer items-center gap-2 rounded-md text-left hover:bg-bg`}>
          {title(s)}
          <span className="relative h-5 rounded-md bg-bg">
            <motion.span className="absolute inset-y-0.5 overflow-hidden rounded" style={{ left: `${x(s.t)}%`, background: TRACK_COLOR[s.track] }}
              initial={{ width: 0 }} animate={{ width: `${Math.max(1.5, (Math.max(s.dur, 2) / span) * 100)}%` }} transition={{ ...spring, delay: 0.03 * i }}>
              {fade(passed(s))}
            </motion.span>
          </span>
          <span className="text-right text-[12px] font-semibold">{right(s)}</span>
          {play(s)}
        </div>
      ))}
      <div className={`grid ${cols} gap-2 font-mono text-[10px] text-muted`}>
        <span />
        <span className="relative h-3">
          {ticks.map((v) => {
            const l = x(t0 + (v - at(t0)) / MIN);
            return l > 4 && l < 96 && <span key={v} className="absolute -translate-x-1/2" style={{ left: `${l}%` }}>{fmtAt(v, now).time}</span>;
          })}
        </span>
        <span />
        <span />
      </div>
    </div>
  );
}

/** Each dish's full recipe at batch scale, for cooking by the list instead of the steps. */
function Recipes() {
  const { calcs } = useBatch();
  const list = recipes(calcs);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="label">{t.cook.recipes}</div>
      <p className="text-[13px] text-muted">{t.cook.recipesSub}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {list.map((r) => (
          <div key={r.name} className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-3" style={{ '--hue': r.hue } as React.CSSProperties}>
            <span className="flex items-baseline gap-1.5 text-sm font-semibold">
              <span className="kit-bg h-2 w-2 shrink-0 rounded-sm" />{r.name}<span className="ml-auto font-mono text-[12px] font-normal text-muted">×{r.n}</span>
            </span>
            {r.rows.map((x, i) => (
              <span key={i} className="flex items-baseline gap-2 text-[13px]">
                <span>{x.name}{x.sub && <span className="text-muted"> · {x.sub}</span>}</span>
                <span className="ml-auto whitespace-nowrap font-mono text-[12px] text-muted">{x.right}</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Labels() {
  const { calcs, plan } = useBatch();
  // useNow: 0 on the server, so the export's build date never meets the visitor's date in hydration (React #418).
  const ms = useNow(false);
  const day = (n: number) => new Date(addDays(ms, n)).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
  // One label per kit and protein, with how many of it go in the fridge and how many in the freezer.
  const kinds = storage(calcs.filter((c) => !c.missing.length), eatPerDay(plan.goal));
  if (!kinds.length || !ms) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="label">{t.cook.labels}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {kinds.map(({ c, n, fridge }) => (
          <div key={c.box.i} className="flex flex-col gap-0.5 rounded-xl border border-dashed border-line bg-surface p-3 text-[12px]" style={{ '--hue': c.box.kit!.hue } as React.CSSProperties}>
            <span className="flex items-center gap-1.5 font-semibold"><span className="kit-bg h-2 w-2 rounded-sm" />{c.box.kit!.name}</span>
            <span className="text-muted">{c.box.protein!.name} · {Math.round(c.m[0])} kcal · {Math.round(c.m[1])} g P</span>
            <span className="text-muted">{t.cook.cooked(day(0))}</span>
            {fridge > 0 && <span className="text-muted">{t.cook.fridge(fridge, day(c.box.protein!.id === 'lax' ? LAX_DAYS : FRIDGE_DAYS))}</span>}
            {n > fridge && <span className="text-muted">{t.cook.freezer(n - fridge, day(0))}</span>}
            <span className="text-muted">{c.box.kit!.heat}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
