// End-of-day check: what you did today that doesn't have time on it yet.

import type { ISODate } from './dates'
import type { CaseEvent, Task, TimeEntry } from './types'

const ATTENDED: CaseEvent['kind'][] = ['deposition', 'hearing', 'trial', 'case_eval', 'facilitation', 'conference', 'meeting']

export interface DaySummary {
  day: ISODate
  /** Hours logged that day (drafts don't count). */
  hours: number
  /** Drafted entries still waiting on hours (any day). */
  drafts: TimeEntry[]
  /** Things finished that day with nothing logged against them. */
  doneNoTime: Task[]
  /** Depositions, hearings and meetings that day with no attendance time logged on the case. */
  eventsNoTime: CaseEvent[]
  doneCount: number
}

export function daySummary(day: ISODate, data: { tasks: Task[]; events: CaseEvent[]; time: TimeEntry[] }): DaySummary {
  const time = data.time.filter((e) => !e.deleted)
  const logged = time.filter((e) => !e.draft && e.date === day)
  const hours = Math.round(logged.reduce((s, e) => s + e.hours, 0) * 10) / 10
  const drafts = time.filter((e) => e.draft)
  const touched = new Set(time.filter((e) => e.date === day && e.taskId).map((e) => e.taskId!))
  const finishedToday = data.tasks.filter((t) => !t.deleted && (t.completedOn === day || t.finishedOn === day))
  const doneNoTime = finishedToday.filter(
    (t) => !touched.has(t.id) && t.category !== 'Admin' && t.kind !== 'followup' && !(t.kind === 'deadline' && /deadline/i.test(t.title)),
  )
  const eventsNoTime = data.events.filter(
    (ev) => !ev.deleted && ev.date === day && ATTENDED.includes(ev.kind) && !logged.some((e) => e.caseId === ev.caseId && e.activityCode === 'A109'),
  )
  return { day, hours, drafts, doneNoTime, eventsNoTime, doneCount: finishedToday.length }
}

/** One-line nudge text for the notification. */
export function nudgeText(s: DaySummary): { title: string; body: string } {
  const parts: string[] = []
  if (s.doneCount) parts.push(`${s.doneCount} thing${s.doneCount > 1 ? 's' : ''} finished today`)
  if (s.drafts.length) parts.push(`${s.drafts.length} drafted entr${s.drafts.length > 1 ? 'ies need' : 'y needs'} hours`)
  if (s.doneNoTime.length) parts.push(`${s.doneNoTime.length} finished with no time`)
  for (const ev of s.eventsNoTime.slice(0, 2)) parts.push(`no time yet for ${ev.title}`)
  return {
    title: `End of day: ${s.hours.toFixed(1)} hrs logged today`,
    body: parts.length ? parts.join(' · ') + '.' : s.hours ? 'Nothing waiting on hours.' : 'Nothing logged yet today.',
  }
}
