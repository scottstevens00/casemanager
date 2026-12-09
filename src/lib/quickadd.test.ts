import { describe, expect, it } from 'vitest'
import { parseQuickAdd } from './quickadd'

const cases = [{ id: 'a', name: 'Adams', status: 'active', createdAt: 0, updatedAt: 0 }] as never

describe('quick add', () => {
  it('reads case, assigner, deadline given and court date', () => {
    const p = parseQuickAdd('Adams: draft RFP responses by Fri for Heidi court 12/1 !', cases, '2026-11-13')
    expect(p).toMatchObject({ title: 'Draft RFP responses', caseId: 'a', due: '2026-11-20', courtDue: '2026-12-01', assignedBy: 'Heidi', priority: 'high' })
  })
  it('follow-ups', () => {
    const p = parseQuickAdd('waiting on Smith re signed authorizations', cases, '2026-11-13')
    expect(p).toMatchObject({ followUp: true, waitingOn: 'Smith', title: 'Signed authorizations' })
  })
})

describe('turn-in date in quick add', () => {
  it('reads "turn in Fri" / "aim for 12/15" as your own turn-in date, not a deadline', () => {
    const p = parseQuickAdd('Clemans: draft motion to compel turn in Fri for Heidi', [{ id: 'c1', name: 'Clemans', status: 'active', createdAt: 0, updatedAt: 0 }], '2026-12-09')
    expect(p.title).toBe('Draft motion to compel')
    expect(p.turnIn).toBe('2026-12-11')
    expect(p.due).toBeUndefined()
    expect(p.assignedBy).toBe('Heidi')
    expect(parseQuickAdd('draft MSD aim for 12/15', [], '2026-12-09').turnIn).toBe('2026-12-15')
  })
})
