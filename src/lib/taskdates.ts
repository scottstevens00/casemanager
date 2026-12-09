// The dates on an assignment: when it was given, the deadline you were given, the actual (court) due date,
// and when you finished. The earliest open date is the one you work to.

import { addBusinessDays, type DayRules, type ISODate } from './dates'
import type { Task, TaskSort } from './types'

/** The date that matters next: the earlier of the deadline you were given and the court date (or the follow-up nudge). */
export function effectiveDue(t: Task): ISODate | undefined {
  if (t.kind === 'followup') return t.nextFollowUp || t.due
  // Finished and handed up for the OK: the deadline you were given is met; what's left is getting it out.
  if (t.finishedOn && t.status !== 'done') return t.due
  const ds = [t.givenDue, t.due].filter(Boolean) as ISODate[]
  if (!ds.length) return undefined
  return ds.sort()[0]
}

/** True if finished on or before the deadline given (or the court date when no deadline was given). */
export function finishedOnTime(t: Task): boolean | undefined {
  const fin = t.finishedOn || (t.status === 'done' ? t.completedOn : undefined)
  if (!fin) return undefined
  const d = t.givenDue || t.due
  if (!d) return undefined
  return fin <= d
}

/** The turn-in (or summary goal) date still ahead of you; none once it's finished. */
export function openTarget(t: Task): ISODate | undefined {
  return t.finishedOn || t.status === 'done' ? undefined : t.target
}

/** Preferred turn-in date: `days` business days before the deadline. */
export function turnInFor(due: ISODate, days: number, rules: DayRules = {}): ISODate {
  return addBusinessDays(due, -Math.max(0, days), rules)
}

/** Tasks whose deadline gets a preferred turn-in date (not follow-ups or summaries, which have their own goal). */
export function usesTurnIn(t: Pick<Task, 'kind'>): boolean {
  return t.kind === 'task' || t.kind === 'deadline'
}

/**
 * The date a task sorts and groups by. Sorting by turn-in date: the earliest of your preferred turn-in date and its
 * deadlines. Sorting by deadline: its deadline. Either way, a task with only a turn-in date (nothing assigned, nothing
 * required by the court) sorts by that date instead of falling to the bottom.
 */
export function sortDate(t: Task, mode: TaskSort = 'turnin'): ISODate | undefined {
  const due = effectiveDue(t)
  const tgt = t.kind === 'followup' ? undefined : openTarget(t)
  if (mode === 'deadline') return due || tgt
  return [due, tgt].filter(Boolean).sort()[0] as ISODate | undefined
}
