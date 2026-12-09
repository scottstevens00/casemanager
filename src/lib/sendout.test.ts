import { describe, expect, it } from 'vitest'
import { approverFor, inSignOff, isQpo, sendStage, stageText } from './sendout'
import { effectiveDue, finishedOnTime, openTarget } from './taskdates'
import type { Task } from './types'

const qpo = (p: Partial<Task> = {}): Task =>
  ({
    id: 'q',
    createdAt: 0,
    updatedAt: 0,
    title: "Stipulated QPO with cover letter and email to plaintiff's counsel",
    kind: 'task',
    status: 'open',
    priority: 'normal',
    wfKey: 'qpo',
    assignedBy: 'Heidi Smith',
    givenDue: '2026-12-10',
    due: '2026-12-18',
    target: '2026-12-11',
    ...p,
  }) as Task

describe('QPO sign-off steps', () => {
  it('recognizes the QPO but not the signed-copy follow-up', () => {
    expect(isQpo(qpo())).toBe(true)
    expect(isQpo(qpo({ wfKey: undefined }))).toBe(true)
    expect(isQpo({ wfKey: 'qpo_followup', kind: 'followup', title: "Signed stipulated QPO back from plaintiff's counsel" })).toBe(false)
  })

  it('goes drafting → waiting on the OK → ready to send → sent', () => {
    expect(sendStage(qpo())).toBe('drafting')
    expect(stageText(qpo())).toBeUndefined()
    const finished = qpo({ finishedOn: '2026-12-08', status: 'waiting' })
    expect(sendStage(finished)).toBe('awaiting_ok')
    expect(stageText(finished)).toBe("Finished — waiting on Heidi's OK")
    expect(inSignOff(finished)).toBe(true)
    const approved = qpo({ finishedOn: '2026-12-08', approvedOn: '2026-12-09', approvedBy: 'Heidi Smith', status: 'in_progress' })
    expect(sendStage(approved)).toBe('ready')
    expect(stageText(approved)).toBe('Heidi approved — ready to send')
    expect(sendStage(qpo({ status: 'done', sentOn: '2026-12-10' }))).toBe('sent')
  })

  it('falls back to the case’s supervising attorney for the OK', () => {
    expect(approverFor({ assignedBy: undefined }, { partner: 'Heidi Smith' })).toBe('Heidi Smith')
    expect(stageText(qpo({ assignedBy: undefined, finishedOn: '2026-12-08' }))).toBe('Finished — waiting on approval')
  })

  it('once finished, the deadline given and turn-in are met; only the send-by date is left', () => {
    const finished = qpo({ finishedOn: '2026-12-08', status: 'waiting' })
    expect(effectiveDue(qpo())).toBe('2026-12-10')
    expect(effectiveDue(finished)).toBe('2026-12-18')
    expect(openTarget(qpo())).toBe('2026-12-11')
    expect(openTarget(finished)).toBeUndefined()
  })

  it('on time is judged by when you finished it, not when it was sent', () => {
    expect(finishedOnTime(qpo({ finishedOn: '2026-12-08', status: 'waiting' }))).toBe(true)
    expect(finishedOnTime(qpo({ finishedOn: '2026-12-08', status: 'done', completedOn: '2026-12-15', sentOn: '2026-12-15' }))).toBe(true)
    expect(finishedOnTime(qpo({ finishedOn: '2026-12-11', status: 'waiting' }))).toBe(false)
    expect(finishedOnTime(qpo())).toBeUndefined()
  })
})

import { buildWeek, weeklyEmailText } from './reports'

describe('weekly report', () => {
  it('shows where the QPO stands', () => {
    const t = qpo({ caseId: 'c1', finishedOn: '2026-12-08', status: 'waiting', waitingOn: 'Heidi Smith' })
    const w = buildWeek('2026-12-08', { tasks: [t], events: [], time: [] })
    const text = weeklyEmailText(w, [{ id: 'c1', name: 'Clemans', status: 'active', createdAt: 0, updatedAt: 0 }], 'Scott Stevens', '2026-12-08')
    expect(text).toContain("Clemans — Stipulated QPO with cover letter and email to plaintiff's counsel [Finished — waiting on Heidi's OK] (goes out by 12/18/2026)")
  })
})

import { sortDate } from './taskdates'

describe('sorting by turn-in date', () => {
  const base = { id: 'x', createdAt: 0, updatedAt: 0, kind: 'task', status: 'open', priority: 'normal' } as const
  it('a task with only a turn-in date sorts by it in either mode', () => {
    const t = { ...base, title: 'Draft the motion', target: '2026-12-14' } as Task
    expect(sortDate(t, 'turnin')).toBe('2026-12-14')
    expect(sortDate(t, 'deadline')).toBe('2026-12-14')
  })
  it('turn-in mode uses the earlier of turn-in and deadline; deadline mode uses the deadline', () => {
    const t = { ...base, title: 'IDS', due: '2026-12-21', target: '2026-12-14' } as Task
    expect(sortDate(t, 'turnin')).toBe('2026-12-14')
    expect(sortDate(t, 'deadline')).toBe('2026-12-21')
  })
  it('a finished task no longer sorts by its turn-in date', () => {
    const t = { ...base, title: 'Stipulated QPO', wfKey: 'qpo', status: 'waiting', finishedOn: '2026-12-08', due: '2026-12-21', target: '2026-12-14' } as Task
    expect(sortDate(t, 'turnin')).toBe('2026-12-21')
  })
})
