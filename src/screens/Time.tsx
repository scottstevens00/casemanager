import { Copy, PictureInPicture2, AlertTriangle, CalendarPlus, ChevronLeft, ChevronRight, ClipboardCheck, Download, FileClock, Pause, Play, Plus, Square, Timer as TimerIcon, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { dropDraft, fillDraft, logDraftFromTimer, undoDraftFromTimer } from '../lib/autodraft'
import { firmPeople, flagsFor } from '../lib/billingctx'
import { continueTimer, linkTargets, linkTimerTo, unlink } from '../lib/links'
import { capsValue } from '../lib/caps'
import { ChainChip } from '../components/Chain'
import { copyForTabs3 } from '../lib/platform'
import { miniSupported, openMiniTimer } from '../components/MiniTimer'
import { addDays, fmtMDY, fmtShort, startOfWeek, todayISO } from '../lib/dates'
import { saveFile } from '../lib/platform'
import { timeXlsx } from '../lib/reports'
import { useStore } from '../lib/store'
import { cancelTimer, elapsedMs, fmtElapsed, fmtStarted, pauseTimer, resumeTimer, startedBeforeToday, startedOn, startTimer, stopTimer, timerHours, timersForEntry, updateTimer, useTimers, type Timer } from '../lib/timer'
import type { TimeEntry } from '../lib/types'
import { navigate, openDialog, toast } from '../lib/ui'
import { codeLabel, roundTenth } from '../lib/utbms'
import { Field } from '../components/ui'

export function Time() {
  const s = useStore()
  const timers = useTimers()
  const [week, setWeek] = useState(startOfWeek(todayISO()))
  const [caseId, setCaseId] = useState('')
  const [narr, setNarr] = useState('')
  const end = addDays(week, 6)
  const all = s.list('time')
  const people = useMemo(() => firmPeople(), [s.version])
  const entries = all
    .filter((t) => !t.draft && t.date >= week && t.date <= end)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  const draftList = all.filter((t) => t.draft).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
  const total = entries.reduce((x, e) => x + e.hours, 0)
  const byDay = Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => ({ d, h: entries.filter((e) => e.date === d).reduce((x, e) => x + e.hours, 0) }))
  const activeCases = s.list('cases').filter((c) => c.status !== 'closed')

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>Time</h1>
          <div className="sub">Tenths of an hour, rounded up, with UTBMS task and activity codes.</div>
        </div>
        <button className="btn" onClick={() => navigate('prebill')}>
          <ClipboardCheck size={14} /> Pre-bill review
        </button>
        <button className="btn" onClick={async () => {
          await saveFile(`Time ${week} to ${end}.xlsx`, timeXlsx(s.list('time'), s.list('cases'), week, end), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
          toast('Spreadsheet downloaded')
        }}>
          <Download size={14} /> Export week
        </button>
        <button className="btn primary" onClick={() => openDialog({ type: 'time' })}>
          <Plus size={14} /> Log time
        </button>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <h2 className="grow">Timers</h2>
          <span className="small muted hide-mobile">One runs at a time — starting or resuming one pauses the others.</span>
          {miniSupported() && (
            <button className="btn sm" onClick={() => openMiniTimer()} title="A small timer bar that stays on top of Word, Outlook and everything else">
              <PictureInPicture2 size={14} /> Mini timer
            </button>
          )}
        </div>
        <div className="list">
          {timers.map((t) => (
            <div key={t.id} className={`timer-row ${t.paused ? '' : 'on'}`}>
              <div className="mono timer-clock">{fmtElapsed(elapsedMs(t))}</div>
              <div className="grow col" style={{ gap: 4, minWidth: 0 }}>
                <div className="row" style={{ gap: 6 }}>
                  <select className="select sm" style={{ maxWidth: 180 }} value={t.caseId || ''} onChange={(e) => updateTimer(t.id, { caseId: e.target.value || undefined })}>
                    <option value="">— General —</option>
                    {activeCases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input className="input sm grow" value={t.narrative || ''} placeholder="What you're working on" onChange={(e) => updateTimer(t.id, { narrative: capsValue(e.target) })} />
                </div>
                <div className="tiny ellipsis" style={{ color: startedBeforeToday(t) ? 'var(--amber)' : 'var(--muted)', fontWeight: startedBeforeToday(t) ? 600 : undefined }}>
                  {fmtStarted(t)}
                  {startedBeforeToday(t) ? ' — the entry will be dated that day' : ''}
                  {t.taskId ? ` · For task: ${s.find('tasks', t.taskId)?.title}` : ''}
                </div>
                {t.linkId && (
                  <div>
                    <ChainChip linkId={t.linkId} self={t.id} />
                  </div>
                )}
              </div>
              {startedBeforeToday(t) && !timers.some((x) => !!t.linkId && x.linkId === t.linkId && !startedBeforeToday(x)) && (
                <button
                  className="btn sm"
                  title={`Start today's part as a new timer, linked to this one. This one stays dated ${fmtShort(startedOn(t))}.`}
                  onClick={() => {
                    continueTimer(t.id)
                    toast(`Started today's part — linked to ${fmtShort(startedOn(t))}`)
                  }}
                >
                  <CalendarPlus size={13} /> Continue today
                </button>
              )}
              <LinkSelect t={t} />
              {t.paused ? (
                <button className="btn sm" onClick={() => resumeTimer(t.id)}>
                  <Play size={13} /> Resume
                </button>
              ) : (
                <button className="btn sm" onClick={() => pauseTimer(t.id)}>
                  <Pause size={13} /> Pause
                </button>
              )}
              <button className="btn sm primary" onClick={() => stopTimer(t.id)}>
                <Square size={12} /> Stop &amp; log
              </button>
              <button className="icon-btn" title="Discard this timer" onClick={() => cancelTimer(t.id)}>
                <X size={14} />
              </button>
            </div>
          ))}
          <div className="row wrap" style={{ alignItems: 'flex-end', padding: '12px 14px' }}>
            <Field label="Case">
              <select className="select" style={{ width: 200 }} value={caseId} onChange={(e) => setCaseId(e.target.value)}>
                <option value="">— General —</option>
                {activeCases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="What are you working on?" className="grow">
              <input
                className="input"
                value={narr}
                placeholder="e.g. Review ER records re: timing of catheter insertion"
                onChange={(e) => setNarr(capsValue(e.target))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    startTimer({ caseId: caseId || undefined, narrative: narr })
                    setNarr('')
                  }
                }}
              />
            </Field>
            <button
              className="btn primary"
              onClick={() => {
                startTimer({ caseId: caseId || undefined, narrative: narr })
                setNarr('')
              }}
            >
              <Play size={14} /> {timers.length ? 'Start another' : 'Start timer'}
            </button>
          </div>
        </div>
      </div>

      {draftList.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <FileClock size={15} />
            <h2 className="grow">Drafted entries — add your hours</h2>
            <span className="count">{draftList.length}</span>
          </div>
          <div className="list">
            {draftList.map((e) => (
              <DraftRow key={e.id} e={e} />
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <button className="icon-btn" onClick={() => setWeek(addDays(week, -7))}>
            <ChevronLeft size={18} />
          </button>
          <h2>Week of {fmtMDY(week)}</h2>
          <button className="icon-btn" onClick={() => setWeek(addDays(week, 7))}>
            <ChevronRight size={18} />
          </button>
          <div className="spacer" />
          <b>{total.toFixed(1)} hrs</b>
        </div>
        <div className="row wrap" style={{ padding: '10px 14px', gap: 6, borderBottom: '1px solid var(--line-2)' }}>
          {byDay.map((x) => (
            <span key={x.d} className={`chip ${x.d === todayISO() ? 'blue' : 'ghost'}`}>
              {fmtShort(x.d).slice(0, 3)} {x.h ? x.h.toFixed(1) : '–'}
            </span>
          ))}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Case</th>
                <th>Hours</th>
                <th>Codes</th>
                <th>Narrative</th>
                <th>Billing</th>
              </tr>
            </thead>
            <tbody>
              {!entries.length && (
                <tr>
                  <td colSpan={6} className="muted">
                    No time this week.
                  </td>
                </tr>
              )}
              {entries.map((t) => {
                const flags = flagsFor(t, all, people)
                return (
                  <tr key={t.id} className="click" onClick={() => openDialog({ type: 'time', id: t.id })}>
                    <td className="nowrap">{fmtShort(t.date)}</td>
                    <td>{s.find('cases', t.caseId)?.name || <span className="muted">General</span>}</td>
                    <td>{t.hours.toFixed(1)}</td>
                    <td className="nowrap small" title={`${codeLabel(t.taskCode)} / ${codeLabel(t.activityCode)}`}>
                      {[t.taskCode, t.activityCode].filter(Boolean).join(' · ') || <span className="muted">—</span>}
                    </td>
                    <td>
                      <span className="row" style={{ alignItems: 'flex-start', gap: 6 }}>
                        <span className="grow">{t.narrative}</span>
                        <button
                          className="icon-btn copy-btn"
                          title="Copy the description to paste into Tabs3"
                          onClick={async (e) => {
                            e.stopPropagation()
                            toast((await copyForTabs3(t.narrative)) ? 'Copied — paste it into Tabs3' : "Couldn't copy", 'ok')
                          }}
                        >
                          <Copy size={14} />
                        </button>
                      </span>
                      {t.linkId && (
                        <>
                          {' '}
                          <ChainChip linkId={t.linkId} self={t.id} />
                        </>
                      )}
                    </td>
                    <td className="nowrap">
                      {flags.length > 0 && (
                        <span className="chip amber" title={flags.map((f) => `${f.label}: ${f.text}`).join('\n')}>
                          <AlertTriangle size={11} /> {flags.length === 1 ? flags[0].label : `${flags.length} warnings`}
                        </span>
                      )}{' '}
                      {t.exportedOn ? <span className="chip green">In Tabs3 file {fmtShort(t.exportedOn)}</span> : t.reviewedOn ? <span className="chip blue">Reviewed</span> : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/** Link a timer to another timer or a logged entry for the same work (or unlink it). */
function LinkSelect({ t }: { t: Timer }) {
  const targets = linkTargets(t)
  if (!targets.length && !t.linkId) return null
  const timersT = targets.filter((x) => x.kind === 'timer')
  const entriesT = targets.filter((x) => x.kind === 'entry')
  return (
    <select
      className="select sm link-select"
      value=""
      title="Link this timer to another timer or a logged entry for the same work. Each keeps its own day."
      onChange={(e) => {
        const v = e.target.value
        if (!v) return
        if (v === 'unlink') {
          unlink('timer', t.id)
          return toast('Unlinked')
        }
        const [kind, id] = v.split(':') as ['timer' | 'entry', string]
        linkTimerTo(t.id, { kind, id })
        toast('Linked — each part still logs on its own day')
      }}
    >
      <option value="">{t.linkId ? 'Linked ▾' : 'Link to…'}</option>
      {t.linkId && <option value="unlink">Unlink this timer</option>}
      {timersT.length > 0 && (
        <optgroup label="Timers">
          {timersT.map((x) => (
            <option key={x.id} value={`timer:${x.id}`}>
              {x.label}
            </option>
          ))}
        </optgroup>
      )}
      {entriesT.length > 0 && (
        <optgroup label="Logged entries">
          {entriesT.map((x) => (
            <option key={x.id} value={`entry:${x.id}`}>
              {x.label}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  )
}

/** A drafted entry with an inline hours box: type the hours, press Enter. */
export function DraftRow({ e, compact }: { e: TimeEntry; compact?: boolean }) {
  const s = useStore()
  const [h, setH] = useState('')
  const c = s.find('cases', e.caseId)
  // A timer you ran for this same work (same task, or the same case) can fill in the hours.
  const matches = timersForEntry(e, useTimers()).slice(0, 2)
  const useTimer = (timerId: string) => {
    const r = logDraftFromTimer(e.id, timerId, Number(h) || 0)
    if (!r) return
    setH('')
    toast(`Logged ${r.hours.toFixed(1)} hr from the timer`, 'ok', { label: 'Undo', run: () => undoDraftFromTimer(e.id, r.timer) })
  }
  const save = () => {
    const n = Number(h)
    if (!n) return toast('Type the hours first', 'warn')
    const hours = roundTenth(n)
    fillDraft(e.id, hours)
    toast(`Logged ${hours.toFixed(1)} hr`)
  }
  return (
    <div className="task-row" onClick={() => openDialog({ type: 'time', id: e.id })}>
      <div className="task-main">
        <div className="task-title">{e.narrative}</div>
        <div className="task-meta">
          {c && <span className="chip case">{c.name}</span>}
          <span>{fmtShort(e.date)}</span>
          {!compact && <span className="small muted">{[e.taskCode, e.activityCode].filter(Boolean).join(' · ')}</span>}
        </div>
      </div>
      <div className="task-actions" style={{ opacity: 1 }} onClick={(x) => x.stopPropagation()}>
        {matches.map((t) => (
          <button
            key={t.id}
            className="btn sm draft-timer"
            title={`Log ${timerHours(t).toFixed(1)} hr from the ${s.find('cases', t.caseId)?.name || 'general'} timer${t.narrative ? ` (“${t.narrative}”)` : ''} · ${fmtStarted(t)}${h ? ` · plus the ${h} hr typed in` : ''} — the timer is cleared`}
            onClick={() => useTimer(t.id)}
          >
            <TimerIcon size={13} />
            <span>Add timer</span>
            <span className="mono">{fmtElapsed(elapsedMs(t))}</span>
          </button>
        ))}
        <input
          className="input sm"
          style={{ width: 64 }}
          type="number"
          step="0.1"
          min="0.1"
          placeholder="hrs"
          value={h}
          onChange={(x) => setH(x.target.value)}
          onKeyDown={(x) => x.key === 'Enter' && save()}
        />
        <button className="btn sm primary" onClick={save}>
          Log
        </button>
        <button className="btn sm ghost" title="Not billable — remove this draft" onClick={() => (dropDraft(e), toast('Draft removed'))}>
          <X size={13} />
        </button>
      </div>
    </div>
  )
}
