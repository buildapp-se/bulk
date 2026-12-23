// Countdown clocks for the cooking steps. Pure: no React, no DOM, so scripts/check.ts runs it.
// Running = absolute end time, paused = ms left. Pause/resume and ± minutes then need no extra fields.
export type Clock = { end: number } | { left: number };

export const start = (min: number, now: number): Clock => ({ end: now + min * 60000 });
export const leftMs = (c: Clock, now: number) => ('end' in c ? c.end - now : c.left);
export const running = (c: Clock) => 'end' in c;
/** Finished and still running: this is what rings. */
export const ringing = (c: Clock, now: number) => 'end' in c && c.end <= now;
/** A session untouched this long is the last cooking, not this one (Tillagning offers Börja om). */
export const STALE_MS = 12 * 3600000;
/** Rang out long ago and never acknowledged: the dock drops it, or a week-old timer rang on every page. */
export const forgotten = (c: Clock, now: number) => 'end' in c && now - c.end > STALE_MS;
/** Clocks of steps not ticked off. A ticked step keeps its clock, so un-ticking it (a stray tap on the row) gives the time back. */
export const activeClocks = (c: { done: Record<string, boolean>; clocks: Record<string, Clock> }) =>
  Object.fromEntries(Object.entries(c.clocks).filter(([id]) => !c.done[id]));
/** The clocks after a step is ticked or un-ticked: one that has rung is spent, one with time left stays. */
export const afterTick = (clocks: Record<string, Clock>, id: string, now: number) =>
  Object.fromEntries(Object.entries(clocks).filter(([k, c]) => k !== id || leftMs(c, now) > 0));
/** What the user last did or is still waiting for is over 12 h old: this progress is the last cooking. A clock counts until it
 *  rings, or an 18 h sous vide offered Börja om (which wipes it) while it ran. A start time pinned by a stopped timer counts too. */
export const staleCook = (c: { done: Record<string, boolean>; sub: Record<string, boolean>; clocks: Record<string, Clock>; at: number | null; last: number | null }, now: number) =>
  now > 0 && c.last !== null && now - Math.max(c.last, ...Object.values(activeClocks(c)).map((x) => ('end' in x ? x.end : 0))) > STALE_MS
  && (c.at !== null || Object.keys(activeClocks(c)).length > 0 || [c.done, c.sub].some((r) => Object.values(r).some(Boolean)));
export const pause = (c: Clock, now: number): Clock => ('end' in c ? { left: Math.max(0, c.end - now) } : c);
export const resume = (c: Clock, now: number): Clock => ('left' in c ? { end: now + c.left } : c);
/** Add or remove time. Never below zero; +1 on a finished clock counts from now, not from when it rang. */
export const nudge = (c: Clock, ms: number, now: number): Clock =>
  'end' in c ? { end: Math.max(now, Math.max(now, c.end) + ms) } : { left: Math.max(0, c.left + ms) };

/** m:ss, or h:mm:ss from an hour. Rounds up so it shows 0:00 only when actually done. */
export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`;
}

// ---------- Wall-clock times for the schedule (device local time, which is the kitchen clock) ----------
export const MIN = 60000;

/** The same time of day `n` calendar days on: n × 24 h lands on the wrong date near midnight when the clocks change. */
export const addDays = (ms: number, n: number) => { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); };

/** "HH:MM" as the next such moment: today, or tomorrow if it has already passed. */
export function readyAt(hhmm: string, now: number): number {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (d.getTime() < now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Wall-clock ms of schedule minute 0. A started timer wins; else "klart kl" puts the last step there; else the first step starts now. */
export const zeroAt = (first: number, last: number, now: number, timer: number | null, ready: string | null) =>
  timer ?? (ready ? readyAt(ready, now) - last * MIN : now - first * MIN);

// Local calendar day number, so "i går"/"i morgon" follow midnight, not 24 h.
const dayNo = (ms: number) => { const d = new Date(ms); return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000); };

/** "14:30", with a day word only when `ms` falls on another day than `ref`: i dag / i kväll / i morgon / i går / tors. */
export function fmtAt(ms: number, now: number, ref = now): { day: string; time: string } {
  const d = new Date(ms);
  const time = d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
  if (dayNo(ms) === dayNo(ref)) return { day: '', time };
  const rel = dayNo(ms) - dayNo(now);
  const day = rel === 0 ? (d.getHours() >= 17 ? 'i kväll' : 'i dag') : rel === 1 ? 'i morgon' : rel === -1 ? 'i går' : d.toLocaleDateString('sv-SE', { weekday: 'short' });
  return { day, time };
}
export const fmtAtStr = (ms: number, now: number, ref = now) => { const x = fmtAt(ms, now, ref); return x.day ? `${x.day} ${x.time}` : x.time; };

// ---------- Calendar file for the long steps ----------
// The page's own alarm needs the page awake; a calendar event rings from the phone itself.
const icsTime = (ms: number) => new Date(Math.floor(ms / MIN) * MIN).toISOString().replace(/[-:]|\.\d{3}/g, ''); // whole minutes, as the schedule shows
const icsText = (s: string) => s.replace(/[\\;,]/g, '\\$&');
/**
 * One calendar event (.ics, RFC 5545) for a step: start and end as the schedule shows them, with a reminder at each.
 * UTC times, so the file is the same moment on any device.
 * ponytail: no line folding at 75 octets, the step titles are short; fold if a description is ever added.
 */
export function ics(uid: string, title: string, doneTitle: string, start: number, end: number, now: number): string {
  const alarm = (trigger: string, text: string) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(text)}`, `TRIGGER${trigger}`, 'END:VALARM'];
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//buildapp.se//Bulk//SV', 'BEGIN:VEVENT',
    `UID:${uid}-${icsTime(start)}@buildapp.se`, `DTSTAMP:${icsTime(now)}`, `DTSTART:${icsTime(start)}`, `DTEND:${icsTime(end)}`, `SUMMARY:${icsText(title)}`,
    ...alarm(':PT0S', title), ...alarm(';RELATED=END:PT0S', doneTitle),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
