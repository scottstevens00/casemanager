// Billing timers. You can keep one per matter; only one runs at a time, so starting or resuming one
// pauses whichever was running (no double-billed minutes). Timers survive reloads.

import { useEffect, useState, useSyncExternalStore } from 'react'
import { roundTenth, suggestCodes } from './utbms'
import { store, uid } from './store'
import { billCaps } from './caps'
import { openDialog } from './ui'
import { addDays, fmtShort, fmtTime, todayISO, type ISODate } from './dates'

export interface Timer {
  id: string
  /** When you first started this timer. Stays put through pauses and resumes; the time entry goes on this day. */
  startedAt?: number
  /** When the current run started (ignored while paused). */
  start: number
  caseId?: string
  taskId?: string
  narrative?: string
  /** Codes from the task's narrative template, used when you stop and log. */
  taskCode?: string
  activityCode?: string
  tplKey?: string
  /** Time banked from earlier runs. */
  bankedMs?: number
  paused?: boolean
  /** Linked with other timers and entries for the same work on other days (each logs on its own day). */
  linkId?: string
}

let timers: Timer[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export async function loadTimer() {
  const saved = await store.kvGet<Timer[]>('timers')
  // Timers from before the start date was kept: the latest run's start is the best guess.
  if (saved) timers = saved.map((t) => ({ ...t, startedAt: t.startedAt ?? t.start, narrative: billCaps(t.narrative) }))
  else {
    // Earlier versions kept a single timer under 'timer'.
    const old = await store.kvGet<Omit<Timer, 'id'>>('timer')
    timers = old ? [{ ...old, id: uid(), startedAt: old.start }] : []
    if (old) {
      void store.kvSet('timers', timers)
      void store.kvSet('timer', undefined)
    }
  }
  emit()
}

function persist() {
  timers = timers.slice()
  void store.kvSet('timers', timers)
  emit()
}

/** Pure: pause every running timer at `now`. */
export function pauseAll(list: Timer[], now: number): Timer[] {
  return list.map((t) => (t.paused ? t : { ...t, paused: true, bankedMs: (t.bankedMs || 0) + (now - t.start) }))
}

/** Pure: resume one timer and pause the rest. */
export function resumeOnly(list: Timer[], id: string, now: number): Timer[] {
  return pauseAll(list, now).map((t) => (t.id === id ? { ...t, paused: false, start: now } : t))
}

/** The day you started the timer. */
export const startedOn = (t: Timer): ISODate => todayISO(new Date(t.startedAt ?? t.start))

/** True if the timer was started on an earlier day than today. */
export const startedBeforeToday = (t: Timer, now = Date.now()) => startedOn(t) < todayISO(new Date(now))

/** "Started today 9:12 AM", "Started yesterday 4:05 PM", "Started Fri Dec 11, 9:12 AM". */
export function fmtStarted(t: Timer, now = Date.now()): string {
  const d = new Date(t.startedAt ?? t.start)
  const time = fmtTime(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`)
  const day = todayISO(d)
  const today = todayISO(new Date(now))
  if (day === today) return `Started today ${time}`
  if (day === addDays(today, -1)) return `Started yesterday ${time}`
  return `Started ${fmtShort(day)}, ${time}`
}

export function elapsedMs(t?: Timer, now = Date.now()) {
  if (!t) return 0
  return (t.bankedMs || 0) + (t.paused ? 0 : now - t.start)
}

export function startTimer(t: Omit<Timer, 'start' | 'id'> = {}) {
  const now = Date.now()
  timers = [...pauseAll(timers, now), { ...t, narrative: billCaps(t.narrative), id: uid(), startedAt: now, start: now, bankedMs: 0 }]
  persist()
}

export function pauseTimer(id?: string) {
  const now = Date.now()
  timers = id ? timers.map((t) => (t.id === id && !t.paused ? pauseAll([t], now)[0] : t)) : pauseAll(timers, now)
  persist()
}

export function resumeTimer(id: string) {
  timers = resumeOnly(timers, id, Date.now())
  persist()
}

export function updateTimer(id: string, patch: Partial<Pick<Timer, 'caseId' | 'narrative' | 'taskId' | 'taskCode' | 'activityCode' | 'tplKey' | 'linkId'>>) {
  if (patch.narrative !== undefined) patch = { ...patch, narrative: billCaps(patch.narrative) }
  timers = timers.map((t) => (t.id === id ? { ...t, ...patch } : t))
  persist()
}

/** Stops a timer and opens Log time with its hours filled in. */
export function stopTimer(id: string) {
  const t = timers.find((x) => x.id === id)
  if (!t) return
  const hours = timerHours(t)
  timers = timers.filter((x) => x.id !== id)
  persist()
  const codes = t.taskCode || t.activityCode ? { taskCode: t.taskCode, activityCode: t.activityCode, tplKey: t.tplKey } : t.narrative ? suggestCodes(t.narrative) : {}
  // Logged on the day you started it, even if you stop it days later.
  openDialog({ type: 'time', draft: { caseId: t.caseId, taskId: t.taskId, narrative: t.narrative || '', hours, date: startedOn(t), linkId: t.linkId, ...codes } })
}

/** Pure: the hours on a timer right now, rounded up to the tenth. */
export const timerHours = (t: Timer, now = Date.now()) => roundTenth(elapsedMs(t, now) / 3_600_000)

export function cancelTimer(id: string) {
  timers = timers.filter((x) => x.id !== id)
  persist()
}

/** Timers tied to a task (so finishing it doesn't also draft an entry for the same work). */
export const timersForTask = (taskId: string) => timers.filter((t) => t.taskId === taskId)

/**
 * Timers that could cover a drafted entry: one on the same task first, then timers on the same case that
 * aren't tied to some other task.
 */
export function timersForEntry(e: { taskId?: string; caseId?: string }, list: Timer[] = timers): Timer[] {
  const sameTask = list.filter((t) => !!e.taskId && t.taskId === e.taskId)
  const sameCase = list.filter((t) => !t.taskId && !!e.caseId && t.caseId === e.caseId)
  return [...sameTask, ...sameCase]
}

export const findTimer = (id: string) => timers.find((t) => t.id === id)

export const allTimers = () => timers

/** Sets or clears the link on several timers at once. */
export function setTimerLinks(patch: Record<string, string | undefined>) {
  timers = timers.map((t) => (t.id in patch ? { ...t, linkId: patch[t.id] } : t))
  persist()
}

/** Puts a timer back (Undo), paused. */
export function restoreTimer(t: Timer) {
  timers = [...timers.filter((x) => x.id !== t.id), { ...pauseAll([t], Date.now())[0] }]
  persist()
}

export const runningTimer = () => timers.find((t) => !t.paused)

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** Re-renders once a second while `on` is true. */
function useTick(on: boolean) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!on) return
    const i = setInterval(() => tick((x) => x + 1), 1000)
    return () => clearInterval(i)
  }, [on])
}

/** All timers, re-rendering every second while one runs. */
export function useTimers(): Timer[] {
  const list = useSyncExternalStore(subscribe, () => timers)
  useTick(list.some((t) => !t.paused))
  return list
}

/** A task's current timer: the running one, else the latest (a task continued over days has one per day). */
export function latestTaskTimer(list: Timer[], taskId: string): Timer | undefined {
  const mine = list.filter((x) => x.taskId === taskId)
  return mine.find((x) => !x.paused) || mine.sort((a, b) => (b.startedAt ?? b.start) - (a.startedAt ?? a.start))[0]
}

/** The timer tied to one task, if any. Only ticks while that timer runs, so long task lists stay quiet. */
export function useTaskTimer(taskId: string): Timer | undefined {
  const list = useSyncExternalStore(subscribe, () => timers)
  const t = latestTaskTimer(list, taskId)
  useTick(!!t && !t.paused)
  return t
}

/** Starts (or resumes) the timer for a task. Starting it pauses whatever else was running. */
export function startTaskTimer(t: Omit<Timer, 'start' | 'id'> & { taskId: string }) {
  const existing = latestTaskTimer(timers, t.taskId)
  if (existing) resumeTimer(existing.id)
  else startTimer(t)
}

export function fmtElapsed(ms: number) {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}
