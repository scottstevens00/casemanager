import { CalendarPlus, CalendarClock, Check as CheckIcon, Clock, Mail, MessageSquareReply, Pause, Play, Repeat, Send, Square, ThumbsUp } from 'lucide-react'
import { approveSendOut, completeTask, dayRules, dueState, effectiveDue, finishedOnTime, markFollowedUp, reopenTask, sendOut, snooze } from '../lib/actions'
import { approverFor, firstName, isQpo, sendStage } from '../lib/sendout'
import { businessDaysBetween, diffDays, fmtShort, relDay, todayISO, type ISODate } from '../lib/dates'
import { store } from '../lib/store'
import { TASK_KIND_LABEL, type Task } from '../lib/types'
import { navigate, openDialog, toast } from '../lib/ui'
import { elapsedMs, fmtElapsed, fmtStarted, pauseTimer, resumeTimer, startedBeforeToday, startedOn, startTaskTimer, stopTimer, useTaskTimer } from '../lib/timer'
import { continueTimer } from '../lib/links'
import { timerNarrative } from '../lib/templates'

export function DueChip({ date, label, done }: { date?: ISODate; label?: string; done?: boolean }) {
  if (!date) return null
  const st = done ? 'later' : dueState(date)
  const cls = st === 'overdue' ? 'red' : st === 'today' ? 'amber' : st === 'soon' ? 'gold' : ''
  const text = st === 'overdue' ? `Overdue · ${fmtShort(date)}` : st === 'today' ? 'Today' : st === 'soon' || st === 'week' ? `${cap(relDay(date))} · ${fmtShort(date)}` : fmtShort(date)
  return (
    <span className={`chip ${cls}`} title={date}>
      {label ? label + ' · ' : ''}
      {text}
    </span>
  )
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Your preferred turn-in date. Past it is a nudge (amber), not overdue. */
export function TurnInChip({ date }: { date: ISODate }) {
  const today = todayISO()
  const past = date < today
  return (
    <span className={`chip ${past || date === today ? 'amber' : 'gold'}`} title={`Preferred turn-in ${date}`}>
      Turn in · {date === today ? 'Today' : past ? `passed ${fmtShort(date)}` : fmtShort(date)}
    </span>
  )
}

export function SummaryProgress({ t }: { t: Task }) {
  if (t.kind !== 'summary' || !t.due) return null
  const ev = t.eventId ? store.find('events', t.eventId) : undefined
  const start = ev?.date || (t.createdAt ? new Date(t.createdAt).toISOString().slice(0, 10) : todayISO())
  const total = Math.max(1, businessDaysBetween(start, t.due, dayRules()))
  const used = Math.max(0, Math.min(total, businessDaysBetween(start, todayISO(), dayRules())))
  const goalAt = t.target ? Math.max(0, Math.min(1, businessDaysBetween(start, t.target, dayRules()) / total)) : undefined
  const late = todayISO() > (t.due || '')
  const pastGoal = !!t.target && todayISO() > t.target
  return (
    <span className="row" style={{ gap: 6 }} title={`${used} of ${total} business days used`}>
      <span className={`progress ${late ? 'late' : pastGoal ? 'warn' : ''}`} style={{ width: 90 }}>
        <span style={{ width: `${(used / total) * 100}%` }} />
        {goalAt !== undefined && <i style={{ left: `${goalAt * 100}%` }} />}
      </span>
      <span className="tiny muted">
        {Math.max(0, total - used)} of {total} biz days left
      </span>
    </span>
  )
}

export function TaskRow({ t, showCase = true, compact }: { t: Task; showCase?: boolean; compact?: boolean }) {
  const c = t.caseId ? store.find('cases', t.caseId) : undefined
  const done = t.status === 'done'
  const due = effectiveDue(t)
  const isFU = t.kind === 'followup'
  const fuDue = isFU && t.nextFollowUp && t.nextFollowUp <= todayISO()
  // The QPO goes finished → approved → sent; only "Sent" starts the follow-up.
  const qpo = isQpo(t)
  const stage = qpo ? sendStage(t) : undefined
  const midway = stage === 'awaiting_ok' || stage === 'ready'
  const who = qpo ? firstName(approverFor(t, c)) : ''
  const approvedLabel = who ? `${who} approved` : 'Approved'
  const checkTitle = done
    ? 'Mark not done'
    : isFU
      ? 'Loop closed'
      : stage === 'drafting'
        ? `Finished — hand it to ${who || 'the supervising attorney'} for the OK`
        : stage === 'awaiting_ok'
          ? approvedLabel
          : stage === 'ready'
            ? "Sent to plaintiff's counsel"
            : 'Mark done'
  return (
    <div className={`task-row ${done ? 'done' : ''}`} onClick={() => openDialog({ type: 'task', id: t.id })}>
      <button
        className={`check ${done ? 'on' : ''} ${midway ? 'part' : ''} ${t.priority === 'high' && !done && !midway ? 'hi' : ''}`}
        title={checkTitle}
        onClick={(e) => {
          e.stopPropagation()
          if (done) reopenTask(t.id)
          else completeTask(t.id)
        }}
      >
        <CheckIcon size={12} strokeWidth={3} />
      </button>
      <div className="task-main">
        <div className="task-title">{t.title}</div>
        <div className="task-meta">
          {showCase && c && (
            <button
              className="chip case"
              onClick={(e) => {
                e.stopPropagation()
                navigate(`case/${c.id}`)
              }}
            >
              {c.name}
            </button>
          )}
          {t.kind !== 'task' && (
            <span className={`chip ${t.kind === 'followup' ? 'purple' : t.kind === 'summary' ? 'blue' : 'ghost'}`}>
              {isFU ? <Repeat size={11} /> : null}
              {TASK_KIND_LABEL[t.kind]}
            </span>
          )}
          {isFU && t.nextFollowUp && !done && <DueChip date={t.nextFollowUp} label="Nudge" />}
          {!isFU && t.kind === 'summary' && t.target && !done && (
            <span className={`chip ${todayISO() > t.target ? 'amber' : 'ghost'}`}>Goal {fmtShort(t.target)}</span>
          )}
          {stage === 'awaiting_ok' && <span className="chip purple">Waiting on {who ? `${who}'s` : 'the'} OK</span>}
          {stage === 'ready' && <span className="chip green">{approvedLabel}{t.approvedOn ? ` ${fmtShort(t.approvedOn)}` : ''} · ready to send</span>}
          {midway && t.finishedOn && <span>finished {fmtShort(t.finishedOn)}</span>}
          {!isFU && t.givenDue && !midway && <DueChip date={t.givenDue} done={done} label={t.assignedBy ? `To ${t.assignedBy.split(' ')[0]}` : 'Given'} />}
          {!isFU && <DueChip date={t.due} done={done} label={midway ? 'Send by' : t.givenDue ? 'Court' : t.kind === 'summary' ? 'Due' : undefined} />}
          {!isFU && !done && !midway && t.kind !== 'summary' && t.target && <TurnInChip date={t.target} />}
          {isFU && t.due && t.due !== t.nextFollowUp && <DueChip date={t.due} label="Due" done={done} />}
          {!compact && t.kind === 'summary' && !done && <SummaryProgress t={t} />}
          {isFU && t.waitingOn && (
            <span>
              Waiting on <b>{t.waitingOn}</b>
              {t.sentOn ? ` · sent ${fmtShort(t.sentOn)}` : ''}
              {t.followUps?.length ? ` · nudged ${t.followUps.length}×` : ''}
            </span>
          )}
          {t.assignedBy && !compact && (
            <span>
              from {t.assignedBy}
              {t.assignedOn ? ` · assigned ${fmtShort(t.assignedOn)}` : ''}
            </span>
          )}
          {!compact && t.status === 'in_progress' && !qpo && <span className="chip blue">In progress</span>}
          {done && t.completedOn && <span>{qpo && t.sentOn ? 'sent' : 'done'} {fmtShort(t.completedOn)}</span>}
          {(done || midway) && finishedOnTime(t) === true && <span className="chip green">On time</span>}
          {(done || midway) && finishedOnTime(t) === false && <span className="chip red">Late</span>}
          {!due && !t.target && !done && !isFU && !midway && t.kind === 'task' && !compact && <span className="faint">no due date</span>}
          {due && !done && diffDays(due, todayISO()) < -30 && <span className="faint">({-diffDays(due, todayISO())} days)</span>}
        </div>
      </div>
      {isFU && !done && (
        <div className="task-actions" onClick={(e) => e.stopPropagation()}>
          {fuDue && (
            <button className="btn sm" title="I followed up — remind me again later" onClick={() => markFollowedUp(t.id)}>
              <Mail size={13} />
              <span>Followed up</span>
            </button>
          )}
          {(t.wfKey === 'pl_ids' || /plaintiff'?s initial disclosures/i.test(t.title)) && (
            <button
              className="btn sm"
              title="Plaintiff served their disclosures — close this and recalculate our IDS date"
              onClick={() => openDialog({ type: 'workflow', caseId: t.caseId, workflowId: 'pl_disclosures_received' })}
            >
              <CalendarClock size={13} />
              <span>Received</span>
            </button>
          )}
          <button className="btn sm" title="They responded — loop closed" onClick={() => completeTask(t.id)}>
            <MessageSquareReply size={13} />
            <span>Closed</span>
          </button>
        </div>
      )}
      {midway && (
        <div className="task-actions" onClick={(e) => e.stopPropagation()}>
          {stage === 'awaiting_ok' ? (
            <button className="btn sm primary" title={`${who || 'The supervising attorney'} gave the green light`} onClick={() => approveSendOut(t.id)}>
              <ThumbsUp size={13} />
              <span>{approvedLabel}</span>
            </button>
          ) : (
            <button className="btn sm primary" title="It went out to plaintiff's counsel — starts the follow-up for the signed copy" onClick={() => sendOut(t.id)}>
              <Send size={13} />
              <span>Sent</span>
            </button>
          )}
        </div>
      )}
      {!isFU && !done && !midway && due && due <= todayISO() && (
        <div className="task-actions hide-mobile" onClick={(e) => e.stopPropagation()}>
          <button className="btn sm ghost" title="Remind me tomorrow" onClick={() => snooze(t.id, 1)}>
            <Clock size={13} />
          </button>
        </div>
      )}
      {!done && <TaskTimer t={t} />}
    </div>
  )
}

/** Start a billing timer right from the task. One per task; starting it pauses any other running timer. */
function TaskTimer({ t }: { t: Task }) {
  const timer = useTaskTimer(t.id)
  if (!timer)
    return (
      <div className="task-actions" onClick={(e) => e.stopPropagation()}>
        <button
          className="btn sm ghost task-timer-start"
          title="Start a timer for this task"
          onClick={() => {
            const d = timerNarrative(t, store.settings.templates)
            startTaskTimer({ taskId: t.id, caseId: t.caseId, narrative: d.narrative, taskCode: d.taskCode, activityCode: d.activityCode, tplKey: d.tplKey })
            toast(`Timer started — ${t.title}`)
          }}
        >
          <Play size={13} />
        </button>
      </div>
    )
  return (
    <div className={`task-actions task-timer ${timer.paused ? 'paused' : 'on'}`} onClick={(e) => e.stopPropagation()}>
      <button
        className="btn sm"
        title={`${timer.paused ? 'Resume this timer (pauses any other)' : 'Pause'} · ${fmtStarted(timer)}`}
        onClick={() => (timer.paused ? resumeTimer(timer.id) : pauseTimer(timer.id))}
      >
        {timer.paused ? <Play size={13} /> : <Pause size={13} />}
        <span className="mono">{fmtElapsed(elapsedMs(timer))}</span>
        {startedBeforeToday(timer) && <span className="timer-since">since {fmtShort(startedOn(timer))}</span>}
      </button>
      {startedBeforeToday(timer) && (
        <button
          className="btn sm"
          title={`Continue today: starts a new timer linked to the ${fmtShort(startedOn(timer))} one, so each day logs on its own date`}
          onClick={() => {
            continueTimer(timer.id)
            toast(`Started today's part — linked to ${fmtShort(startedOn(timer))}`)
          }}
        >
          <CalendarPlus size={13} />
          <span>Today</span>
        </button>
      )}
      <button className="btn sm" title={`Stop and log the time (dated ${fmtShort(startedOn(timer))})`} onClick={() => stopTimer(timer.id)}>
        <Square size={12} />
      </button>
    </div>
  )
}
