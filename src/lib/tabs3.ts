// Spreadsheet of fee entries for Tabs3, imported through PracticeMaster's Import Data Wizard
// (Tabs3 Knowledge Base article R11724), which then syncs them into Tabs3 Billing as unbilled time.
//
// One header row, one row per entry, nothing else on the sheet, so the import wizard can map columns.
// NOTE: the column layout below is a placeholder until we have the exact layout from R11724 or a sample
// file from billing. Change TABS3_COLUMNS to match it; nothing else needs to move.

import type { ISODate } from './dates'
import type { Case, Settings, TimeEntry } from './types'
import { buildXlsx, type Cell } from './xlsx'

export interface Tabs3Row {
  clientId: string
  date: ISODate
  timekeeper: string
  transactionCode: string
  taskCode: string
  activityCode: string
  hours: number
  description: string
}

export const TABS3_COLUMNS: { header: string; width: number; value: (r: Tabs3Row) => Cell | string | number }[] = [
  { header: 'Client ID', width: 14, value: (r) => r.clientId },
  { header: 'Date', width: 11, value: (r) => ({ v: r.date, date: true }) },
  { header: 'Timekeeper', width: 11, value: (r) => r.timekeeper },
  { header: 'Transaction Code', width: 12, value: (r) => r.transactionCode },
  { header: 'Task Code', width: 10, value: (r) => r.taskCode },
  { header: 'Activity Code', width: 10, value: (r) => r.activityCode },
  { header: 'Hours Worked', width: 10, value: (r) => ({ v: r.hours, s: 'hours' }) },
  { header: 'Hours to Bill', width: 10, value: (r) => ({ v: r.hours, s: 'hours' }) },
  { header: 'Description', width: 90, value: (r) => r.description },
]

/** The Tabs3 client ID for a case: its own billing ID, else the file number. */
export const clientIdFor = (c?: Case) => (c?.billingId || c?.fileNo || '').trim()

export function tabs3Rows(entries: TimeEntry[], cases: Case[], settings: Pick<Settings, 'timekeeperId' | 'tabs3TransactionCode' | 'billingCaps'>): Tabs3Row[] {
  const cmap = new Map(cases.map((c) => [c.id, c]))
  return entries
    .filter((e) => !e.deleted && !e.draft && e.hours > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((e) => ({
      clientId: clientIdFor(e.caseId ? cmap.get(e.caseId) : undefined),
      date: e.date,
      timekeeper: (settings.timekeeperId || '').trim(),
      transactionCode: (settings.tabs3TransactionCode || '').trim(),
      taskCode: e.taskCode || '',
      activityCode: e.activityCode || '',
      hours: Math.round(e.hours * 10) / 10,
      description: (settings.billingCaps === false ? e.narrative : e.narrative.toUpperCase()).replace(/\s+/g, ' ').trim(),
    }))
}

export function tabs3Xlsx(rows: Tabs3Row[]): Uint8Array {
  return buildXlsx([
    {
      name: 'Fees',
      widths: TABS3_COLUMNS.map((c) => c.width),
      rows: [TABS3_COLUMNS.map((c) => ({ v: c.header, s: 'bold' as const })), ...rows.map((r) => TABS3_COLUMNS.map((c) => c.value(r)))],
      landscape: true,
    },
  ])
}

/** Problems that would make the import fail or land time on the wrong matter. */
export function exportProblems(entries: TimeEntry[], cases: Case[], settings: Pick<Settings, 'timekeeperId'>): string[] {
  const out: string[] = []
  if (!settings.timekeeperId?.trim()) out.push('Add your Tabs3 timekeeper number in Settings → Billing.')
  const cmap = new Map(cases.map((c) => [c.id, c]))
  const noId = new Set<string>()
  let general = 0
  for (const e of entries) {
    if (!e.caseId) general++
    else if (!clientIdFor(cmap.get(e.caseId))) noId.add(cmap.get(e.caseId)?.name || 'Unknown case')
  }
  if (general) out.push(`${general} reviewed entr${general === 1 ? 'y has' : 'ies have'} no case, so ${general === 1 ? "it's" : "they're"} held back. Pick a case.`)
  if (noId.size) out.push(`No Tabs3 client ID or file number on ${[...noId].join(', ')}, so ${noId.size === 1 ? 'its' : 'their'} time is held back. Add it on the case.`)
  return out
}
