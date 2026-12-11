// Billing timers. You can keep one per matter; only one runs at a time, so starting or resuming one
// pauses whichever was running (no double-billed minutes). Timers survive reloads.

import { useEffect, useState, useSyncExternalStore } from 'react'
import { roundTenth, suggestCodes } from './utbms'
import { store, uid } from './store'
import { openDialog } from './ui'
import { todayISO } from './dates'

export interface Timer {
  id: string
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
}

let timers: Timer[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export async function loadTimer() {
  const saved = await store.kvGet<Timer[]>('timers')
  if (saved) timers = saved
  else {
    // Earlier versions kept a single timer under 'timer'.
    const old = await store.kvGet<Omit<Timer, 'id'>>('timer')
    timers = old ? [{ ...old, id: uid() }] : []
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

export function elapsedMs(t?: Timer, now = Date.now()) {
  if (!t) return 0
  return (t.bankedMs || 0) + (t.paused ? 0 : now - t.start)
}

export function startTimer(t: Omit<Timer, 'start' | 'id'> = {}) {
  const now = Date.now()
  timers = [...pauseAll(timers, now), { ...t, id: uid(), start: now, bankedMs: 0 }]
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

export function updateTimer(id: string, patch: Partial<Pick<Timer, 'caseId' | 'narrative' | 'taskId' | 'taskCode' | 'activityCode' | 'tplKey'>>) {
  timers = timers.map((t) => (t.id === id ? { ...t, ...patch } : t))
  persist()
}

/** Stops a timer and opens Log time with its hours filled in. */
export function stopTimer(id: string) {
  const t = timers.find((x) => x.id === id)
  if (!t) return
  const hours = roundTenth(elapsedMs(t) / 3_600_000)
  timers = timers.filter((x) => x.id !== id)
  persist()
  const codes = t.taskCode || t.activityCode ? { taskCode: t.taskCode, activityCode: t.activityCode, tplKey: t.tplKey } : t.narrative ? suggestCodes(t.narrative) : {}
  openDialog({ type: 'time', draft: { caseId: t.caseId, taskId: t.taskId, narrative: t.narrative || '', hours, date: todayISO(), ...codes } })
}

export function cancelTimer(id: string) {
  timers = timers.filter((x) => x.id !== id)
  persist()
}

/** Timers tied to a task (so finishing it doesn't also draft an entry for the same work). */
export const timersForTask = (taskId: string) => timers.filter((t) => t.taskId === taskId)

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

/** The timer tied to one task, if any. Only ticks while that timer runs, so long task lists stay quiet. */
export function useTaskTimer(taskId: string): Timer | undefined {
  const list = useSyncExternalStore(subscribe, () => timers)
  const t = list.find((x) => x.taskId === taskId)
  useTick(!!t && !t.paused)
  return t
}

/** Starts (or resumes) the timer for a task. One timer per task; starting it pauses whatever else was running. */
export function startTaskTimer(t: Omit<Timer, 'start' | 'id'> & { taskId: string }) {
  const existing = timers.find((x) => x.taskId === t.taskId)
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
