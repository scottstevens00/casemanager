import { unzipSync, strFromU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { daySummary, nudgeText } from './eod'
import { computeReminders } from './reminders'
import { clientIdFor, exportProblems, tabs3Rows, tabs3Xlsx, TABS3_COLUMNS } from './tabs3'
import { elapsedMs, pauseAll, resumeOnly, type Timer } from './timer'
import { DEFAULT_SETTINGS, type Case, type CaseEvent, type Task, type TimeEntry } from './types'

const base = { createdAt: 0, updatedAt: 0 }
const te = (p: Partial<TimeEntry>): TimeEntry => ({ id: 'e', ...base, date: '2026-12-10', hours: 0.5, narrative: 'Draft answer to complaint.', ...p }) as TimeEntry
const task = (p: Partial<Task>): Task => ({ id: 't', ...base, title: 'Answer', kind: 'task', status: 'done', priority: 'normal', ...p }) as Task

describe('multiple timers', () => {
  const list: Timer[] = [
    { id: 'a', start: 0, bankedMs: 0 },
    { id: 'b', start: 0, bankedMs: 60_000, paused: true },
  ]
  it('resuming one pauses the running one and banks its time', () => {
    const next = resumeOnly(list, 'b', 120_000)
    expect(next.find((t) => t.id === 'a')).toMatchObject({ paused: true, bankedMs: 120_000 })
    expect(next.find((t) => t.id === 'b')).toMatchObject({ paused: false, start: 120_000, bankedMs: 60_000 })
    expect(next.filter((t) => !t.paused)).toHaveLength(1)
    expect(elapsedMs(next.find((t) => t.id === 'b'), 180_000)).toBe(120_000)
  })
  it('pausing everything leaves nothing running', () => {
    expect(pauseAll(list, 30_000).every((t) => t.paused)).toBe(true)
  })
})

describe('Tabs3 spreadsheet', () => {
  const cases = [{ id: 'c1', ...base, name: 'Adams', status: 'active', fileNo: '1001.004' } as Case, { id: 'c2', ...base, name: 'Bloom', status: 'active', billingId: '2002.001', fileNo: 'X' } as Case]
  it('uses the Tabs3 client ID, else the file number, and skips drafts', () => {
    expect(clientIdFor(cases[1])).toBe('2002.001')
    const rows = tabs3Rows(
      [te({ id: '1', caseId: 'c1', taskCode: 'L210', activityCode: 'A103', hours: 1.2 }), te({ id: '2', caseId: 'c2', draft: true, hours: 0 }), te({ id: '3', caseId: 'c2', date: '2026-12-09', hours: 0.3, narrative: 'Review  plaintiff\n disclosures.' })],
      cases,
      { timekeeperId: '37', tabs3TransactionCode: '1' },
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ clientId: '2002.001', date: '2026-12-09', timekeeper: '37', description: 'REVIEW PLAINTIFF DISCLOSURES.' })
    expect(rows[1]).toMatchObject({ clientId: '1001.004', taskCode: 'L210', activityCode: 'A103', hours: 1.2, transactionCode: '1' })
  })
  it('writes one header row then data, with real dates and numbers', () => {
    const xlsx = tabs3Xlsx(tabs3Rows([te({ caseId: 'c1', hours: 1.2 })], cases, { timekeeperId: '37' }))
    const sheet = strFromU8(unzipSync(xlsx)['xl/worksheets/sheet1.xml'])
    expect(sheet).toContain('<row r="1">')
    expect(sheet).toContain('Hours Worked')
    expect(sheet).toContain('<row r="2">')
    expect(sheet).not.toContain('<row r="3">')
    expect(sheet).toMatch(/<v>46366<\/v>/) // 12/10/2026 as an Excel date
    expect(sheet).toMatch(/<v>1\.2<\/v>/)
    expect(TABS3_COLUMNS.length).toBeGreaterThan(5)
  })
  it('lists what would break the import', () => {
    const p = exportProblems([te({ caseId: undefined }), te({ caseId: 'c3' })], [...cases, { id: 'c3', ...base, name: 'Clemans', status: 'active' } as Case], { timekeeperId: '' })
    expect(p.join(' ')).toMatch(/timekeeper/)
    expect(p.join(' ')).toMatch(/no case/)
    expect(p.join(' ')).toMatch(/Clemans/)
  })
})

describe('end of day', () => {
  const events = [{ id: 'ev', ...base, caseId: 'c1', title: 'Deposition of Dr. Smith', kind: 'deposition', date: '2026-12-10' } as CaseEvent]
  it('finds finished work with no time, drafts, and depositions with no attendance time', () => {
    const s = daySummary('2026-12-10', {
      tasks: [task({ id: 'a', completedOn: '2026-12-10' }), task({ id: 'b', completedOn: '2026-12-10', title: 'SOL memo' }), task({ id: 'c', completedOn: '2026-12-10', category: 'Admin' })],
      events,
      time: [te({ id: '1', taskId: 'a', hours: 1 }), te({ id: '2', draft: true, hours: 0 })],
    })
    expect(s.hours).toBe(1)
    expect(s.drafts).toHaveLength(1)
    expect(s.doneNoTime.map((t) => t.id)).toEqual(['b'])
    expect(s.eventsNoTime).toHaveLength(1)
    expect(nudgeText(s).title).toBe('End of day: 1.0 hrs logged today')
    expect(nudgeText(s).body).toMatch(/1 drafted entry needs hours/)
  })
  it('a logged attendance entry clears the deposition', () => {
    const s = daySummary('2026-12-10', { tasks: [], events, time: [te({ caseId: 'c1', activityCode: 'A109', hours: 3 })] })
    expect(s.eventsNoTime).toHaveLength(0)
  })
  it('nudges on business days at the set time, and not on weekends', () => {
    const settings = { ...DEFAULT_SETTINGS, endOfDayTime: '16:45' }
    const from = new Date(2026, 11, 10, 0, 0).getTime() // Thu
    const to = new Date(2026, 11, 14, 23, 0).getTime() // Mon
    const now = new Date(2026, 11, 10, 9, 0).getTime()
    const rs = computeReminders({ tasks: [], events: [], cases: [], time: [] }, settings, from, to, now).filter((r) => r.key.startsWith('eod:'))
    expect(rs.map((r) => r.key)).toEqual(['eod:2026-12-10', 'eod:2026-12-11', 'eod:2026-12-14'])
    expect(new Date(rs[0].at).getHours()).toBe(16)
    expect(rs[0].url).toBe('#/time')
    const off = computeReminders({ tasks: [], events: [], cases: [], time: [] }, { ...settings, endOfDayTime: '' }, from, to, now)
    expect(off.some((r) => r.key.startsWith('eod:'))).toBe(false)
  })
})

describe('Tabs3 export in caps', () => {
  it('sends narratives in ALL CAPS unless caps is turned off', () => {
    const e = { id: 'x', createdAt: 0, updatedAt: 0, caseId: 'c1', date: '2026-12-16', hours: 0.5, narrative: 'Draft answer to complaint.' } as TimeEntry
    const cases = [{ id: 'c1', name: 'Howell', billingId: '1234', status: 'active', createdAt: 0, updatedAt: 0 }] as Case[]
    expect(tabs3Rows([e], cases, {})[0].description).toBe('DRAFT ANSWER TO COMPLAINT.')
    expect(tabs3Rows([e], cases, { billingCaps: false })[0].description).toBe('Draft answer to complaint.')
  })
})
