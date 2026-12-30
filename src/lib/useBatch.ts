'use client';
import { useEffect, useMemo, useState } from 'react';
import { calcBox, offGoal, resolveBoxes, schedule, shopping, targets, type BoxCalc } from './calc.ts';
import { perBox } from './kitprice.ts';
import { forRegion, live, PRICES, type Offer, type Prices } from './price.ts';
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

/** The region's prices and the offers valid today. The build's own date until mounted, so the export and hydration agree. */
export function usePrices(): { P: Prices; offers: Offer[] } {
  const { region } = usePlan();
  const day = useToday() || PRICES.at;
  return useMemo(() => {
    const P = forRegion(PRICES, region);
    return { P, offers: live(P, day) };
  }, [region, day]);
}

/** What the batch costs per complete box. */
export function useBatchPrice(calcs: readonly BoxCalc[]) {
  const { P, offers } = usePrices();
  return useMemo(() => perBox(calcs, P, offers), [calcs, P, offers]);
}
