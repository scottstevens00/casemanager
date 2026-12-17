import { describe, expect, it } from 'vitest'
import { fmtStarted, pauseAll, resumeOnly, startedBeforeToday, startedOn, type Timer } from './timer'

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()

describe('timer start date', () => {
  const t: Timer = { id: 't1', startedAt: at(11, 9, 12), start: at(11, 9, 12), bankedMs: 0 }

  it('keeps the day you started it through pauses and resumes', () => {
    const paused = pauseAll([t], at(11, 10))
    const resumed = resumeOnly(paused, 't1', at(14, 8, 30))
    expect(resumed[0].start).toBe(at(14, 8, 30))
    expect(resumed[0].startedAt).toBe(at(11, 9, 12))
    expect(startedOn(resumed[0])).toBe('2026-12-11')
  })

  it('says when it was started', () => {
    expect(fmtStarted(t, at(11, 15))).toBe('Started today 9:12 AM')
    expect(fmtStarted(t, at(12, 8))).toBe('Started yesterday 9:12 AM')
    expect(fmtStarted(t, at(14, 12))).toBe('Started Fri Dec 11, 9:12 AM')
    expect(startedBeforeToday(t, at(11, 23))).toBe(false)
    expect(startedBeforeToday(t, at(14, 9))).toBe(true)
  })

  it('falls back to the current run for timers saved before this was tracked', () => {
    expect(startedOn({ id: 'old', start: at(10, 16, 5), paused: true, bankedMs: 60_000 })).toBe('2026-12-10')
  })
})

import { timerHours, timersForEntry } from './timer'

describe('timers for a drafted entry', () => {
  const howell: Timer = { id: 'h', caseId: 'howell', start: 0, bankedMs: (2 * 3600 + 34 * 60 + 28) * 1000, paused: true }
  const peterson: Timer = { id: 'p', caseId: 'peterson', taskId: 'ids', start: 0, bankedMs: 60_000, paused: true }
  const howellOther: Timer = { id: 'h2', caseId: 'howell', taskId: 'other-task', start: 0, bankedMs: 60_000, paused: true }

  it('matches the timer on the same task, or an untied timer on the same case', () => {
    expect(timersForEntry({ caseId: 'howell', taskId: 'witness-list' }, [howell, peterson, howellOther]).map((t) => t.id)).toEqual(['h'])
    expect(timersForEntry({ caseId: 'peterson', taskId: 'ids' }, [howell, peterson]).map((t) => t.id)).toEqual(['p'])
    expect(timersForEntry({ caseId: 'bruton' }, [howell, peterson])).toEqual([])
  })

  it('rounds the timer up to the tenth', () => {
    expect(timerHours(howell)).toBe(2.6)
  })
})

import { timerTitle } from './launch'

describe('window title while a timer runs', () => {
  it('shows hours and minutes and the case', () => {
    expect(timerTitle((42 * 60 + 59) * 1000, 'HOWELL')).toBe('▶ 0:42 · HOWELL')
    expect(timerTitle((2 * 3600 + 5 * 60) * 1000, 'Bruton')).toBe('▶ 2:05 · Bruton')
  })
})
