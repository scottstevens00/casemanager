// Works out when to remind you about each task, follow-up and event.

import { addDays, fmtLong, fmtTime, isWorkingDay, todayISO, type ISODate } from './dates'
import { daySummary, nudgeText } from './eod'
import type { Case, CaseEvent, Settings, Task, TimeEntry } from './types'

export interface Reminder {
  key: string
  at: number
  title: string
  body: string
  taskId?: string
  eventId?: string
  caseId?: string
  /** Where clicking it goes, when it isn't a task (e.g. '#/time'). */
  url?: string
}

export function localTime(date: ISODate, time: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = (time || '08:30').split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime()
}

function caseLabel(cases: Map<string, Case>, id?: string) {
  const c = id ? cases.get(id) : undefined
  return c ? `[${c.name}] ` : ''
}

export function computeReminders(
  data: { tasks: Task[]; events: CaseEvent[]; cases: Case[]; time?: TimeEntry[] },
  settings: Settings,
  from: number,
  to: number,
  now: number = Date.now(),
): Reminder[] {
  const out: Reminder[] = []
  const cases = new Map(data.cases.map((c) => [c.id, c]))
  const push = (r: Reminder) => {
    if (r.at >= from && r.at <= to) out.push(r)
  }
  const morning = settings.morningTime || '08:30'

  for (const t of data.tasks) {
    if (t.deleted || t.status === 'done') continue
    const cl = caseLabel(cases, t.caseId)
    if (t.kind === 'followup') {
      if (t.nextFollowUp) {
        const since = t.sentOn ? ` since ${fmtLong(t.sentOn)}` : ''
        push({
          key: `t:${t.id}:fu:${t.nextFollowUp}`,
          at: localTime(t.nextFollowUp, morning),
          title: `Follow up: ${cl}${t.title}`,
          body: t.waitingOn ? `Still waiting on ${t.waitingOn}${since}.` : `Check whether this loop is closed.`,
          taskId: t.id,
          caseId: t.caseId,
        })
      }
      if (t.due && t.due !== t.nextFollowUp) {
        push({ key: `t:${t.id}:due:${t.due}:0`, at: localTime(t.due, morning), title: `Due today: ${cl}${t.title}`, body: t.waitingOn ? `Waiting on ${t.waitingOn}.` : '', taskId: t.id, caseId: t.caseId })
      }
    } else if (t.due || t.givenDue) {
      if (t.givenDue && t.givenDue !== t.due && !t.finishedOn) {
        const to = t.assignedBy ? ` to ${t.assignedBy}` : ''
        for (const d of settings.deadlineReminderDays) {
          const day = addDays(t.givenDue, -d)
          push({
            key: `t:${t.id}:given:${t.givenDue}:${d}`,
            at: localTime(day, morning),
            title: d === 0 ? `Due${to} today: ${cl}${t.title}` : d === 1 ? `Due${to} tomorrow: ${cl}${t.title}` : `Due${to} in ${d} days: ${cl}${t.title}`,
            body: `Deadline you were given: ${fmtLong(t.givenDue)}.${t.due ? ` Court date ${fmtLong(t.due)}.` : ''}`,
            taskId: t.id,
            caseId: t.caseId,
          })
        }
      }
      if (t.due) for (const d of settings.deadlineReminderDays) {
        const day = addDays(t.due!, -d)
        push({
          key: `t:${t.id}:due:${t.due}:${d}`,
          at: localTime(day, morning),
          title: t.givenDue
            ? d === 0 ? `Court date today: ${cl}${t.title}` : d === 1 ? `Court date tomorrow: ${cl}${t.title}` : `Court date in ${d} days: ${cl}${t.title}`
            : d === 0 ? `Due today: ${cl}${t.title}` : d === 1 ? `Due tomorrow: ${cl}${t.title}` : `Due in ${d} days: ${cl}${t.title}`,
          body: `${t.givenDue ? 'Court date' : 'Deadline'} ${fmtLong(t.due!)}${t.dueTime ? ' at ' + fmtTime(t.dueTime) : ''}.`,
          taskId: t.id,
          caseId: t.caseId,
        })
      }
    }
    if ((t.kind === 'task' || t.kind === 'deadline') && t.target && t.target !== t.due && !t.finishedOn) {
      push({
        key: `t:${t.id}:turnin:${t.target}`,
        at: localTime(t.target, morning),
        title: `Turn in today: ${cl}${t.title}`,
        body: t.due ? `Your preferred turn-in date. Due ${fmtLong(t.due)}.` : 'Your preferred turn-in date.',
        taskId: t.id,
        caseId: t.caseId,
      })
    }
    if (t.kind === 'summary' && t.target) {
      push({
        key: `t:${t.id}:target:${t.target}`,
        at: localTime(t.target, morning),
        title: `Summary goal today: ${cl}${t.title}`,
        body: t.due ? `Hard deadline ${fmtLong(t.due)}.` : '',
        taskId: t.id,
        caseId: t.caseId,
      })
    }
    for (const r of t.remind || []) {
      const [d, tm] = r.split('T')
      push({ key: `t:${t.id}:r:${r}`, at: localTime(d, tm || morning), title: `Reminder: ${cl}${t.title}`, body: t.due ? `Due ${fmtLong(t.due)}.` : '', taskId: t.id, caseId: t.caseId })
    }
  }

  for (const e of data.events) {
    if (e.deleted) continue
    const cl = caseLabel(cases, e.caseId)
    const when = e.time ? ` at ${fmtTime(e.time)}` : ''
    push({
      key: `e:${e.id}:${e.date}:prev`,
      at: localTime(addDays(e.date, -1), morning),
      title: `Tomorrow: ${cl}${e.title}`,
      body: `${fmtLong(e.date)}${when}${e.location ? ' — ' + e.location : ''}`,
      eventId: e.id,
      caseId: e.caseId,
    })
    if (e.time) {
      push({
        key: `e:${e.id}:${e.date}:${e.time}:1h`,
        at: localTime(e.date, e.time) - 60 * 60_000,
        title: `In 1 hour: ${cl}${e.title}`,
        body: `${fmtTime(e.time)}${e.location ? ' — ' + e.location : ''}`,
        eventId: e.id,
        caseId: e.caseId,
      })
    } else {
      push({ key: `e:${e.id}:${e.date}:day`, at: localTime(e.date, morning), title: `Today: ${cl}${e.title}`, body: e.location || '', eventId: e.id, caseId: e.caseId })
    }
  }
  // End-of-day time nudge on business days. Today's says what's missing; later days (scheduled ahead on the phone) say it generally.
  if (settings.endOfDayTime && data.time) {
    const today = todayISO(new Date(now))
    const last = todayISO(new Date(to))
    for (let d = todayISO(new Date(from)); d <= last; d = addDays(d, 1)) {
      // A missed nudge from an earlier day isn't worth a pop-up the next morning.
      if (d < today || !isWorkingDay(d, { extraClosed: settings.extraClosed })) continue
      const text =
        d === today
          ? nudgeText(daySummary(d, { tasks: data.tasks, events: data.events, time: data.time }))
          : { title: 'End of day: log your time', body: 'Add hours to drafted entries and anything you finished today.' }
      push({ key: `eod:${d}`, at: localTime(d, settings.endOfDayTime), title: text.title, body: text.body, url: '#/time' })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}
