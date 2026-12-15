import { describe, expect, it } from 'vitest'
import { chainParts } from './links'
import { latestTaskTimer, type Timer } from './timer'
import type { TimeEntry } from './types'

const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime()
const entry = (p: Partial<TimeEntry>): TimeEntry => ({ id: 'e', createdAt: 0, updatedAt: 0, date: '2026-12-11', hours: 1, narrative: 'x', ...p }) as TimeEntry

describe('linked work over several days', () => {
  it('lists each part on its own day, oldest first', () => {
    const entries = [entry({ id: 'fri', date: '2026-12-11', hours: 2.6, linkId: 'L' }), entry({ id: 'other', date: '2026-12-12', linkId: 'M' }), entry({ id: 'draft', date: '2026-12-14', draft: true, linkId: 'L' })]
    const timers: Timer[] = [{ id: 'tue', startedAt: at(15, 9), start: at(15, 9), bankedMs: 0, linkId: 'L' }, { id: 'mon', startedAt: at(14, 9), start: at(14, 9), bankedMs: 3_600_000, paused: true, linkId: 'L' }]
    const parts = chainParts('L', entries, timers, at(15, 10))
    expect(parts.map((p) => [p.id, p.date])).toEqual([
      ['fri', '2026-12-11'],
      ['mon', '2026-12-14'],
      ['tue', '2026-12-15'],
    ])
    expect(parts[1].hours).toBe(1)
    expect(parts[2].running).toBe(true)
    expect(chainParts(undefined, entries, timers)).toEqual([])
  })

  it("a task's timer is the running one, else the latest day's", () => {
    const fri: Timer = { id: 'fri', taskId: 't', startedAt: at(11, 9), start: at(11, 9), paused: true }
    const mon: Timer = { id: 'mon', taskId: 't', startedAt: at(14, 9), start: at(14, 9), paused: true }
    expect(latestTaskTimer([fri, mon], 't')?.id).toBe('mon')
    expect(latestTaskTimer([{ ...fri, paused: false }, mon], 't')?.id).toBe('fri')
  })
})
