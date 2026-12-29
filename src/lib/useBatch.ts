'use client';
import { useEffect, useMemo, useState } from 'react';
import { calcBox, offGoal, resolveBoxes, schedule, shopping, targets, type BoxCalc } from './calc.ts';
import { usePlan } from './store.ts';

/** Everything the views need, derived from the persisted plan. */
export function useBatch() {
  const plan = usePlan();
  return useMemo(() => {
    const t = targets(plan.goal);
    const calcs = resolveBoxes(plan).map((b) => calcBox(b, plan, t));
    const full = calcs.filter((c) => c.missing.length === 0);
    const avg = full.length ? full.reduce((s, c) => s.map((v, i) => v + c.m[i] / full.length), [0, 0, 0, 0]) : [0, 0, 0, 0];
    return { plan, t, calcs, avg, incomplete: calcs.filter((c) => c.missing.length), offGoal: (c: BoxCalc) => offGoal(c, t), sched: schedule(full, plan), shop: shopping(full) };
  }, [plan]);
}

/** The device's date, YYYY-MM-DD, '' until mounted (static export). Offers expire at midnight, and the app can stay open on the phone overnight. */
export function useToday() {
  const [day, setDay] = useState('');
  useEffect(() => {
    const f = () => setDay(new Date().toLocaleDateString('sv-SE'));
    f();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  return day;
}
