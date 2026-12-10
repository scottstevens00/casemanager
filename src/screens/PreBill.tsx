import { AlertTriangle, Check as CheckIcon, ClipboardCheck, Download, FileClock, FileSpreadsheet, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { matterFlags } from '../lib/billing'
import { firmPeople, flagsFor, okFlag } from '../lib/billingctx'
import { addDays, fmtMDY, fmtShort, startOfWeek, todayISO, type ISODate } from '../lib/dates'
import { saveFile } from '../lib/platform'
import { useStore } from '../lib/store'
import { clientIdFor, exportProblems, tabs3Rows, tabs3Xlsx } from '../lib/tabs3'
import type { TimeEntry } from '../lib/types'
import { confirmAction, navigate, openDialog, toast } from '../lib/ui'
import { codeLabel } from '../lib/utbms'
import { Empty } from '../components/ui'
import { DraftRow } from './Time'

type Range = 'open' | 'week' | 'lastweek' | 'month' | 'custom'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function PreBill() {
  const s = useStore()
  const today = todayISO()
  const [range, setRange] = useState<Range>('open')
  const [from, setFrom] = useState(startOfWeek(today))
  const [to, setTo] = useState(today)
  const people = useMemo(() => firmPeople(), [s.version])
  const all = s.list('time')

  const [lo, hi]: [ISODate, ISODate] =
    range === 'week'
      ? [startOfWeek(today), addDays(startOfWeek(today), 6)]
      : range === 'lastweek'
        ? [addDays(startOfWeek(today), -7), addDays(startOfWeek(today), -1)]
        : range === 'month'
          ? [today.slice(0, 8) + '01', today]
          : range === 'custom'
            ? [from, to]
            : ['0000-01-01', '9999-12-31']
  const inRange = (e: TimeEntry) => e.date >= lo && e.date <= hi
  const draftList = all.filter((e) => e.draft && inRange(e))
  const entries = all.filter((e) => !e.draft && inRange(e) && (range !== 'open' || !e.exportedOn))
  const flagsById = new Map(entries.map((e) => [e.id, flagsFor(e, all, people)]))
  const groups = new Map<string, TimeEntry[]>()
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)) {
    const k = e.caseId || ''
    groups.set(k, [...(groups.get(k) || []), e])
  }
  const caseOrder = [...groups.keys()].sort((a, b) => (s.find('cases', a)?.name || '~').localeCompare(s.find('cases', b)?.name || '~'))
  const reviewed = entries.filter((e) => e.reviewedOn && !e.exportedOn)
  // Entries with no case or no Tabs3 client ID would land on the wrong matter (or fail), so they wait.
  const ready = reviewed.filter((e) => !!clientIdFor(s.find('cases', e.caseId)))
  const heldBack = reviewed.length - ready.length
  const readyHours = ready.reduce((x, e) => x + e.hours, 0)
  const flagged = entries.filter((e) => !e.exportedOn && flagsById.get(e.id)!.length)
  const problems = reviewed.length ? exportProblems(reviewed, s.list('cases'), s.settings) : []
  const noTimekeeper = !s.settings.timekeeperId?.trim()

  const markReviewed = (list: TimeEntry[], on: boolean) => {
    for (const e of list) if (!e.exportedOn) s.save('time', { id: e.id, reviewedOn: on ? today : undefined })
  }

  const doExport = async () => {
    const batch = `${today} ${new Date().toTimeString().slice(0, 5)}`
    const rows = tabs3Rows(ready, s.list('cases'), s.settings)
    await saveFile(`Tabs3 time ${s.settings.timekeeperId ? s.settings.timekeeperId + ' ' : ''}${today}.xlsx`, tabs3Xlsx(rows), XLSX)
    const ids = ready.map((e) => e.id)
    for (const id of ids) s.save('time', { id, exportedOn: today, exportBatch: batch })
    toast(`${ids.length} entries (${readyHours.toFixed(1)} hrs) in the Tabs3 spreadsheet`, 'ok', {
      label: 'Undo',
      run: () => {
        for (const id of ids) s.save('time', { id, exportedOn: undefined, exportBatch: undefined })
      },
    })
  }

  const exportClick = () => {
    if (!ready.length || noTimekeeper) return
    const stillFlagged = ready.filter((e) => flagsById.get(e.id)!.length).length
    if (stillFlagged)
      confirmAction('Export with warnings?', () => void doExport(), {
        body: `${stillFlagged} of these ${ready.length} entries still have billing warnings. Fix them or mark them fine first, or export anyway.`,
        confirmLabel: 'Export anyway',
      })
    else void doExport()
  }

  // Past exports, newest first.
  const batches = useMemo(() => {
    const m = new Map<string, TimeEntry[]>()
    for (const e of all) if (e.exportBatch) m.set(e.exportBatch, [...(m.get(e.exportBatch) || []), e])
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [all])

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>Pre-bill review</h1>
          <div className="sub">Check each entry, clear the warnings, mark it reviewed, then export the reviewed ones to a Tabs3 spreadsheet.</div>
        </div>
        <button className="btn" onClick={() => navigate('time')}>
          Time
        </button>
      </div>

      <div className="row wrap" style={{ marginBottom: 14, gap: 8 }}>
        <div className="seg">
          {(
            [
              ['open', 'Not yet exported'],
              ['week', 'This week'],
              ['lastweek', 'Last week'],
              ['month', 'This month'],
              ['custom', 'Dates…'],
            ] as [Range, string][]
          ).map(([k, label]) => (
            <button key={k} className={range === k ? 'on' : ''} onClick={() => setRange(k)}>
              {label}
            </button>
          ))}
        </div>
        {range === 'custom' && (
          <>
            <input className="input sm" type="date" style={{ width: 150 }} value={from} onChange={(e) => setFrom(e.target.value)} />
            <span className="muted">to</span>
            <input className="input sm" type="date" style={{ width: 150 }} value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        )}
        <div className="spacer" />
        <span className="chip ghost">{entries.length} entries · {entries.reduce((x, e) => x + e.hours, 0).toFixed(1)} hrs</span>
        {flagged.length > 0 && (
          <span className="chip amber">
            <AlertTriangle size={11} /> {flagged.length} with warnings
          </span>
        )}
        {draftList.length > 0 && <span className="chip blue">{draftList.length} drafts need hours</span>}
      </div>

      {draftList.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <FileClock size={15} />
            <h2 className="grow">Drafted entries — add your hours first</h2>
          </div>
          <div className="list">
            {draftList.map((e) => (
              <DraftRow key={e.id} e={e} />
            ))}
          </div>
        </div>
      )}

      {!entries.length && (
        <div className="card">
          <Empty>{range === 'open' ? 'Everything logged has been exported.' : 'No time in these dates.'}</Empty>
        </div>
      )}

      <div className="stack">
        {caseOrder.map((cid) => {
          const list = groups.get(cid)!
          const c = s.find('cases', cid)
          const hrs = list.reduce((x, e) => x + e.hours, 0)
          const open = list.filter((e) => !e.exportedOn)
          const allReviewed = open.length > 0 && open.every((e) => e.reviewedOn)
          const mflags = matterFlags(list)
          const clientId = clientIdFor(c)
          return (
            <div key={cid || 'general'} className="card">
              <div className="card-head">
                <div className="grow">
                  <h2 style={{ cursor: c ? 'pointer' : undefined }} onClick={() => c && navigate(`case/${c.id}`)}>
                    {c?.name || 'No case'}
                  </h2>
                  <div className="small muted">
                    {c ? (clientId ? `Tabs3 ${clientId}` : <span style={{ color: 'var(--amber)' }}>No Tabs3 client ID</span>) : 'Pick a case for these entries before exporting'}
                    {c?.carrier ? ` · ${c.carrier}` : ''}
                    {c?.claimNo ? ` · Claim ${c.claimNo}` : ''}
                  </div>
                </div>
                <b>{hrs.toFixed(1)} hrs</b>
                {open.length > 0 && (
                  <button className={`btn sm ${allReviewed ? '' : 'primary'}`} onClick={() => markReviewed(open, !allReviewed)}>
                    <ClipboardCheck size={13} /> {allReviewed ? 'Unmark all' : 'Mark all reviewed'}
                  </button>
                )}
              </div>
              {mflags.map((m) => (
                <div key={m} className="bill-flag" style={{ margin: '10px 14px 0' }}>
                  <AlertTriangle size={14} />
                  <div>{m}</div>
                </div>
              ))}
              <div>
                {list.map((e) => {
                  const flags = flagsById.get(e.id)!
                  return (
                    <div key={e.id} className={`prebill-entry ${e.reviewedOn ? 'reviewed' : ''} ${e.exportedOn ? 'exported' : ''}`}>
                      <button
                        className={`check ${e.reviewedOn || e.exportedOn ? 'on' : ''}`}
                        disabled={!!e.exportedOn}
                        title={e.exportedOn ? `In the ${fmtShort(e.exportedOn)} Tabs3 spreadsheet` : e.reviewedOn ? 'Reviewed — click to unmark' : 'Mark reviewed'}
                        onClick={() => markReviewed([e], !e.reviewedOn)}
                      >
                        <CheckIcon size={12} strokeWidth={3} />
                      </button>
                      <span className="nowrap">{fmtShort(e.date)}</span>
                      <b>{e.hours.toFixed(1)}</b>
                      <span className="small codes nowrap" title={`${codeLabel(e.taskCode)} / ${codeLabel(e.activityCode)}`}>
                        {[e.taskCode, e.activityCode].filter(Boolean).join(' · ') || <span style={{ color: 'var(--amber)' }}>no codes</span>}
                      </span>
                      <div>
                        <div className="narr" onClick={() => openDialog({ type: 'time', id: e.id })}>
                          {e.narrative}
                          {e.exportedOn && <span className="chip green" style={{ marginLeft: 6 }}>In Tabs3 file {fmtShort(e.exportedOn)}</span>}
                        </div>
                        {!e.exportedOn && flags.length > 0 && (
                          <div className="bill-flags">
                            {flags.map((f) => (
                              <div key={f.id} className={`bill-flag k-${f.kind}`}>
                                <AlertTriangle size={13} />
                                <div>
                                  <b>{f.label}.</b> {f.text}
                                </div>
                                <button className="btn sm ghost" onClick={() => openDialog({ type: 'time', id: e.id })}>
                                  Fix
                                </button>
                                <button className="btn sm ghost" title="Keep it as is — stop warning about this on this entry" onClick={() => okFlag(e, f.id)}>
                                  It's fine
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {batches.length > 0 && (
        <details className="card card-body" style={{ marginTop: 16 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 650 }}>
            <FileSpreadsheet size={14} style={{ verticalAlign: -2 }} /> Past Tabs3 spreadsheets ({batches.length})
          </summary>
          <div className="col" style={{ gap: 6, marginTop: 10 }}>
            {batches.map(([b, list]) => (
              <div key={b} className="row wrap small">
                <span className="grow">
                  {fmtMDY(b.slice(0, 10))} {b.slice(11)} · {list.length} entries · {list.reduce((x, e) => x + e.hours, 0).toFixed(1)} hrs
                </span>
                <button className="btn sm" onClick={() => void saveFile(`Tabs3 time ${b.replace(':', '')}.xlsx`, tabs3Xlsx(tabs3Rows(list, s.list('cases'), s.settings)), XLSX)}>
                  <Download size={13} /> Download again
                </button>
                <button
                  className="btn sm ghost"
                  title="Use this if the import didn't go through — the entries go back to review"
                  onClick={() =>
                    confirmAction('Send these back to review?', () => {
                      for (const e of list) s.save('time', { id: e.id, exportedOn: undefined, exportBatch: undefined })
                      toast('Back in review')
                    }, { body: "Only do this if Tabs3 didn't get them. Otherwise they'll be exported twice.", confirmLabel: 'Send back' })
                  }
                >
                  <Undo2 size={13} /> Send back to review
                </button>
              </div>
            ))}
          </div>
        </details>
      )}

      <div className="prebill-bar">
        <ClipboardCheck size={16} />
        <div className="grow">
          <b>{ready.length} ready</b> {ready.length ? `· ${readyHours.toFixed(1)} hrs for Tabs3` : reviewed.length ? '' : '— check entries off as reviewed to export them'}
          {heldBack > 0 && <span className="small muted"> · {heldBack} reviewed but held back</span>}
          {problems.map((p) => (
            <div key={p} className="small" style={{ color: 'var(--amber)' }}>
              {p}
            </div>
          ))}
        </div>
        <button className="btn primary" disabled={!ready.length || noTimekeeper} onClick={exportClick}>
          <Download size={14} /> Export to Tabs3 spreadsheet
        </button>
      </div>
    </div>
  )
}
