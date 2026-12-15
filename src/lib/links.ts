// Work that runs over several days. Each day is its own timer and time entry, dated that day; linked parts
// share a linkId so you can see they're the same work. "Continue today" starts the next day's part.

import { addDays, fmtShort, todayISO, type ISODate } from './dates'
import { store, uid } from './store'
import { allTimers, elapsedMs, findTimer, setTimerLinks, startedOn, startTimer, type Timer } from './timer'
import type { TimeEntry } from './types'

export interface Part {
  kind: 'timer' | 'entry'
  id: string
  date: ISODate
  hours: number
  running?: boolean
}

/** Pure: the parts of a linked chain, oldest first. */
export function chainParts(linkId: string | undefined, entries: TimeEntry[], timers: Timer[], now = Date.now()): Part[] {
  if (!linkId) return []
  const es: Part[] = entries.filter((e) => e.linkId === linkId && !e.draft).map((e) => ({ kind: 'entry', id: e.id, date: e.date, hours: e.hours }))
  const ts: Part[] = timers
    .filter((t) => t.linkId === linkId)
    .map((t) => ({ kind: 'timer', id: t.id, date: startedOn(t), hours: elapsedMs(t, now) / 3_600_000, running: !t.paused }))
  return [...es, ...ts].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? 0 : a.kind === 'entry' ? -1 : 1))
}

export const partsOf = (linkId?: string) => chainParts(linkId, store.list('time'), allTimers())

/** Moves everything in one chain into another. */
function relabel(from: string, to: string) {
  for (const e of store.list('time')) if (e.linkId === from) store.save('time', { id: e.id, linkId: to })
  const patch: Record<string, string> = {}
  for (const t of allTimers()) if (t.linkId === from) patch[t.id] = to
  if (Object.keys(patch).length) setTimerLinks(patch)
}

/** Starts today's part of a timer's work as a new timer, linked to it. The earlier one keeps its own day. */
export function continueTimer(id: string) {
  const t = findTimer(id)
  if (!t) return
  const linkId = t.linkId || uid()
  if (!t.linkId) setTimerLinks({ [id]: linkId })
  startTimer({ caseId: t.caseId, taskId: t.taskId, narrative: t.narrative, taskCode: t.taskCode, activityCode: t.activityCode, tplKey: t.tplKey, linkId })
}

/** Starts a timer for today that continues a logged entry, linked to it. */
export function continueEntry(id: string) {
  const e = store.find('time', id)
  if (!e) return
  const linkId = e.linkId || uid()
  if (!e.linkId) store.save('time', { id, linkId })
  startTimer({ caseId: e.caseId, taskId: e.taskId, narrative: e.narrative, taskCode: e.taskCode, activityCode: e.activityCode, tplKey: e.tplKey, linkId })
}

/** Attaches a timer to another timer or a logged entry (and everything already linked to either). */
export function linkTimerTo(timerId: string, target: { kind: 'timer' | 'entry'; id: string }) {
  const t = findTimer(timerId)
  if (!t) return
  const targetLink = target.kind === 'timer' ? findTimer(target.id)?.linkId : store.find('time', target.id)?.linkId
  const linkId = targetLink || t.linkId || uid()
  if (target.kind === 'timer') setTimerLinks({ [target.id]: linkId })
  else store.save('time', { id: target.id, linkId })
  if (t.linkId && t.linkId !== linkId) relabel(t.linkId, linkId)
  setTimerLinks({ [timerId]: linkId })
}

/** Takes one timer or entry out of its chain; a chain left with one part is cleared too. */
export function unlink(kind: 'timer' | 'entry', id: string) {
  const linkId = kind === 'timer' ? findTimer(id)?.linkId : store.find('time', id)?.linkId
  if (!linkId) return
  if (kind === 'timer') setTimerLinks({ [id]: undefined })
  else store.save('time', { id, linkId: undefined })
  const rest = partsOf(linkId)
  if (rest.length === 1) unlink(rest[0].kind, rest[0].id)
}

/** What a timer can be linked to: other timers, then entries from the last 30 days (same case first). */
export function linkTargets(t: Timer): { kind: 'timer' | 'entry'; id: string; label: string }[] {
  const out: { kind: 'timer' | 'entry'; id: string; label: string }[] = []
  const name = (caseId?: string) => (caseId ? store.find('cases', caseId)?.name : undefined) || 'General'
  const short = (s?: string) => (s && s.length > 40 ? s.slice(0, 40) + '…' : s || '')
  for (const x of allTimers()) {
    if (x.id === t.id || (t.linkId && x.linkId === t.linkId)) continue
    out.push({ kind: 'timer', id: x.id, label: `Timer · ${name(x.caseId)}${x.narrative ? ' · ' + short(x.narrative) : ''} · started ${fmtShort(startedOn(x))}` })
  }
  const since = addDays(todayISO(), -30)
  const entries = store
    .list('time')
    .filter((e) => !e.draft && e.date >= since && !(t.linkId && e.linkId === t.linkId))
    .sort((a, b) => Number(b.caseId === t.caseId) - Number(a.caseId === t.caseId) || b.date.localeCompare(a.date))
    .slice(0, 12)
  for (const e of entries) out.push({ kind: 'entry', id: e.id, label: `Logged ${fmtShort(e.date)} · ${name(e.caseId)} · ${e.hours.toFixed(1)} hr · ${short(e.narrative)}` })
  return out
}
