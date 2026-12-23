import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { tabs3Text } from './platform'
import { taskListXlsx } from './reports'
import type { Case, Task } from './types'

const task = (p: Partial<Task>): Task => ({ id: Math.random().toString(36), createdAt: 0, updatedAt: 0, kind: 'task', status: 'open', priority: 'normal', title: 'X', ...p }) as Task

describe('full task list spreadsheet', () => {
  it('has an Open tab and a Completed tab with every task', () => {
    const cases = [{ id: 'c1', name: 'HOWELL', status: 'active', createdAt: 0, updatedAt: 0 }] as Case[]
    const tasks = [
      task({ caseId: 'c1', title: 'DRAFT SUPPLEMENTAL WITNESS LIST', assignedBy: 'Heidi', assignedOn: '2026-12-01', givenDue: '2026-12-28' }),
      task({ caseId: 'c1', title: 'SOL MEMO', status: 'done', completedOn: '2026-11-20', givenDue: '2026-11-21' }),
      task({ title: 'OLD DELETED', deleted: true } as Partial<Task>),
    ]
    const files = unzipSync(taskListXlsx(tasks, cases, 'Scott Stevens', '2026-12-23'))
    const wb = strFromU8(files['xl/workbook.xml'])
    expect(wb).toContain('name="Open"')
    expect(wb).toContain('name="Completed"')
    const all = Object.entries(files).filter(([k]) => k.startsWith('xl/')).map(([, v]) => strFromU8(v)).join('\n')
    expect(all).toContain('DRAFT SUPPLEMENTAL WITNESS LIST')
    expect(all).toContain('SOL MEMO')
    expect(all).not.toContain('OLD DELETED')
    expect(strFromU8(files['xl/worksheets/sheet1.xml'])).toContain('autoFilter')
  })
})

describe('copy for Tabs3', () => {
  it('puts the description on one line without extra spaces', () => {
    expect(tabs3Text('  DRAFT ANSWER\nTO COMPLAINT.  ')).toBe('DRAFT ANSWER TO COMPLAINT.')
    expect(tabs3Text(undefined)).toBe('')
  })
})
