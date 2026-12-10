// Runs the billing checks with what the app knows: the case's carrier, your other entries,
// your restricted words and carrier limits, and who's in the firm.

import { checkEntry, type Flag } from './billing'
import { store } from './store'
import type { TimeEntry } from './types'

/** Supervising attorneys and anyone who has given you an assignment — the people an "internal conference" would be with. */
export function firmPeople(): string[] {
  const names = new Set<string>()
  for (const t of store.list('tasks')) if (t.assignedBy) names.add(t.assignedBy)
  for (const c of store.list('cases')) if (c.partner) names.add(c.partner)
  return [...names].filter((n) => /^[A-Za-z][a-z]{2,}\b/.test(n.trim()))
}

export function flagsFor(e: Partial<TimeEntry>, others: TimeEntry[] = store.list('time'), people: string[] = firmPeople()): Flag[] {
  const c = e.caseId ? store.find('cases', e.caseId) : undefined
  return checkEntry(e, {
    carrier: c?.carrier,
    others,
    restrictedWords: store.settings.restrictedWords,
    hourLimits: store.settings.hourLimits,
    people,
  })
}

/** Marks one warning as fine for this entry. */
export function okFlag(e: TimeEntry, flagId: string) {
  store.save('time', { id: e.id, okFlags: [...new Set([...(e.okFlags || []), flagId])] })
}
