// Drafts a time entry when you finish something billable, so the narrative and codes are ready
// and you only add the hours. Drafts don't count toward totals or exports until they have hours.

import { todayISO, type ISODate } from './dates'
import { store } from './store'
import { draftNarrative, type DraftStep } from './templates'
import { timersForTask } from './timer'
import type { Task, TimeEntry } from './types'

export function autoDraft(t: Task, step: DraftStep, on: ISODate = todayISO()): TimeEntry | undefined {
  if (store.settings.autoDraftTime === false) return undefined
  // A timer on this task will log the time itself when you stop it.
  if (timersForTask(t.id).length) return undefined
  const d = draftNarrative(t, step, store.settings.templates)
  if (!d) return undefined
  const sameDay = store.list('time').filter((e) => e.taskId === t.id && e.date === on)
  const covered = sameDay.some((e) => (d.tplKey && e.tplKey === d.tplKey) || (!e.draft && !e.tplKey && (step === 'done' || step === 'qpo_finished')))
  if (covered) return undefined
  return store.save('time', {
    caseId: t.caseId,
    taskId: t.id,
    date: on,
    hours: 0,
    draft: true,
    narrative: d.narrative,
    taskCode: d.taskCode,
    activityCode: d.activityCode,
    tplKey: d.tplKey,
  } as TimeEntry)
}

/** Removes a draft (used by Undo, and by "Not billable"). */
export function dropDraft(e?: TimeEntry) {
  if (e && store.find('time', e.id)?.draft) store.remove('time', e.id)
}

export const drafts = (): TimeEntry[] => store.list('time').filter((e) => e.draft).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)

/** Gives a draft its hours, making it a real entry. */
export function fillDraft(id: string, hours: number, patch: Partial<TimeEntry> = {}) {
  store.save('time', { ...patch, id, hours, draft: false })
}

/** Toast wording after finishing something: drafted, or its timer is still going. */
export function draftNote(t: Task, draft?: TimeEntry): string {
  if (draft) return ' · time entry drafted'
  if (timersForTask(t.id).length) return ' · it still has a timer — stop it to log the time'
  return ''
}
