// Common actions on tasks, follow-ups and events.

import { addBusinessDays, addDays, computeForward, diffDays, fmtShort, todayISO, type DayRules, type ISODate } from './dates'
import { effectiveDue, sortDate, turnInFor } from './taskdates'
import { approverFor, firstName, isQpo, sendStage } from './sendout'
import { store } from './store'
import type { CaseEvent, Task, TaskSort } from './types'
import { toast } from './ui'
import { summaryDatesFor } from './workflows'
import { autoDraft, dropDraft } from './autodraft'

const drafted = ' · time entry drafted'

export const dayRules = (): DayRules => ({ extraClosed: store.settings.extraClosed })

export { effectiveDue, finishedOnTime, openTarget, sortDate } from './taskdates'
export { isQpo, sendStage } from './sendout'

export type DueState = 'overdue' | 'today' | 'soon' | 'week' | 'later' | 'none'

export function dueState(d: ISODate | undefined, today = todayISO()): DueState {
  if (!d) return 'none'
  const n = diffDays(d, today)
  if (n < 0) return 'overdue'
  if (n === 0) return 'today'
  if (n <= 3) return 'soon'
  if (n <= 7) return 'week'
  return 'later'
}

export function completeTask(id: string) {
  const t = store.find('tasks', id)
  if (!t) return
  // The QPO checks off in steps: finished, then approved, then sent.
  if (isQpo(t)) return advanceSendOut(id)
  const prev = { status: t.status, completedAt: t.completedAt, completedOn: t.completedOn }
  const saved = store.save('tasks', { id, status: 'done', completedAt: Date.now(), completedOn: todayISO() })
  const draft = autoDraft(saved, 'done')
  toast((t.kind === 'followup' ? 'Loop closed' : 'Done') + (draft ? drafted : ''), 'ok', {
    label: 'Undo',
    run: () => {
      store.save('tasks', { id, ...prev })
      dropDraft(draft)
    },
  })
}

const snapshot = (t: Task): Partial<Task> => ({
  status: t.status,
  finishedOn: t.finishedOn,
  approvedOn: t.approvedOn,
  approvedBy: t.approvedBy,
  waitingOn: t.waitingOn,
  sentOn: t.sentOn,
  completedOn: t.completedOn,
  completedAt: t.completedAt,
})

const approver = (t: Task) => approverFor(t, t.caseId ? store.find('cases', t.caseId) : undefined)

/** Moves the QPO to its next step: finished → approved → sent. */
export function advanceSendOut(id: string) {
  const t = store.find('tasks', id)
  if (!t) return
  const stage = sendStage(t)
  if (stage === 'drafting') finishSendOut(id)
  else if (stage === 'awaiting_ok') approveSendOut(id)
  else if (stage === 'ready') sendOut(id)
}

/** You finished the QPO and handed it up. No follow-up yet; it waits on the supervising attorney's OK. */
export function finishSendOut(id: string) {
  const t = store.find('tasks', id)
  if (!t) return
  const prev = snapshot(t)
  const who = approver(t)
  const saved = store.save('tasks', { id, finishedOn: todayISO(), status: 'waiting', waitingOn: who })
  const draft = autoDraft(saved, 'qpo_finished')
  const name = firstName(who)
  toast((name ? `QPO finished — click “${name} approved” when you get the OK` : 'QPO finished — click Approved when you get the OK') + (draft ? drafted : ''), 'ok', {
    label: 'Undo',
    run: () => {
      store.save('tasks', { id, ...prev })
      dropDraft(draft)
    },
  })
}

/** The supervising attorney gave the green light; next step is sending it. */
export function approveSendOut(id: string) {
  const t = store.find('tasks', id)
  if (!t) return
  const prev = snapshot(t)
  const who = approver(t)
  const today = todayISO()
  store.save('tasks', { id, finishedOn: t.finishedOn || today, approvedOn: today, approvedBy: who, status: 'in_progress', waitingOn: undefined })
  const name = firstName(who)
  toast(`${name ? name + ' approved' : 'Approved'} — click Sent when it goes out`, 'ok', { label: 'Undo', run: () => store.save('tasks', { id, ...prev }) })
}

/** The QPO went out to plaintiff's counsel: closes it and starts the follow-up for the signed copy. */
export function sendOut(id: string, on: ISODate = todayISO()) {
  const t = store.find('tasks', id)
  if (!t) return
  const prev = snapshot(t)
  const saved = store.save('tasks', { id, finishedOn: t.finishedOn || on, sentOn: on, status: 'done', completedOn: on, completedAt: Date.now(), waitingOn: undefined })
  const followUp = afterCompleted({ ...t, sentOn: on, status: 'done' })
  const draft = autoDraft(saved, 'qpo_sent', on)
  toast((followUp ? `QPO sent — first follow-up ${fmtShort(followUp.nextFollowUp!)}` : 'QPO sent') + (draft ? drafted : ''), 'ok', {
    label: 'Undo',
    run: () => {
      store.save('tasks', { id, ...prev })
      if (followUp) store.remove('tasks', followUp.id)
      dropDraft(draft)
    },
  })
}

/**
 * Runs when the QPO is marked sent. Starts a follow-up for the signed copy, first nudge N business days
 * after it went out (3 by default). Returns the follow-up it created, if any.
 */
export function afterCompleted(t: Task): Task | undefined {
  if (!isQpo(t)) return undefined
  const open = store.list('tasks').filter((x) => x.caseId === t.caseId && x.status !== 'done')
  if (open.some((x) => x.wfKey === 'qpo_followup' || (x.kind === 'followup' && /signed.*qpo/i.test(x.title)))) return undefined
  const sent = t.sentOn || t.completedOn || todayISO()
  const days = store.settings.qpoFollowUpBusinessDays
  const next = addBusinessDays(sent, days, dayRules())
  return store.save('tasks', {
    caseId: t.caseId,
    title: "Signed stipulated QPO back from plaintiff's counsel",
    kind: 'followup',
    wfKey: 'qpo_followup',
    category: 'Correspondence',
    priority: 'normal',
    status: 'waiting',
    waitingOn: "Plaintiff's counsel",
    sentOn: sent,
    sentVia: 'letter+email',
    nextFollowUp: next,
    followUpEvery: days,
    assignedBy: t.assignedBy,
    assignedOn: sent,
    rule: `First nudge ${days} business days after the QPO went out.`,
    source: 'QPO sent',
  } as Task)
}

/** Drafts that are still waiting on hours go away when the step that made them is undone. */
function dropOpenDrafts(taskId: string, tplKey?: string) {
  for (const e of store.list('time')) if (e.taskId === taskId && e.draft && (!tplKey || e.tplKey === tplKey)) store.remove('time', e.id)
}

export function reopenTask(id: string) {
  const t = store.find('tasks', id)
  if (t) dropOpenDrafts(id, isQpo(t) ? 'qpo_send' : undefined)
  if (t && isQpo(t)) {
    // Back to the step before sending.
    const status = t.approvedOn ? 'in_progress' : t.finishedOn ? 'waiting' : 'open'
    store.save('tasks', { id, status, sentOn: undefined, completedAt: undefined, completedOn: undefined, waitingOn: status === 'waiting' ? approver(t) : undefined })
    return
  }
  store.save('tasks', { id, status: 'open', completedAt: undefined, completedOn: undefined })
}

export function markFollowedUp(id: string, note?: string) {
  const t = store.find('tasks', id)
  if (!t) return
  const today = todayISO()
  const every = t.followUpEvery || store.settings.followUpBusinessDays
  const next = addBusinessDays(today, every, dayRules())
  const prev = { status: t.status, followUps: t.followUps, nextFollowUp: t.nextFollowUp }
  const saved = store.save('tasks', {
    id,
    status: 'waiting',
    followUps: [...(t.followUps || []), { date: today, note }],
    nextFollowUp: next,
  })
  const draft = autoDraft(saved, 'followup_sent')
  toast(`Logged. Next nudge ${next === addDays(today, 1) ? 'tomorrow' : 'in ' + every + ' business days'}.` + (draft ? drafted : ''), 'ok', {
    label: 'Undo',
    run: () => {
      store.save('tasks', { id, ...prev })
      dropDraft(draft)
    },
  })
}

export function snooze(id: string, businessDays = 1) {
  const t = store.find('tasks', id)
  if (!t) return
  const next = addBusinessDays(todayISO(), businessDays, dayRules())
  if (t.kind === 'followup') store.save('tasks', { id, nextFollowUp: next })
  else store.save('tasks', { id, remind: [...(t.remind || []), `${next}T${store.settings.morningTime}`] })
  toast(`Snoozed until ${next}`)
}

/** Saves an event; a deposition's summary deadlines move with its date. */
export function saveEvent(data: Partial<CaseEvent> & { id?: string }) {
  const before = data.id ? store.find('events', data.id) : undefined
  const ev = store.save('events', data)
  if (before && before.date !== ev.date) {
    const linked = store.list('tasks').filter((t) => t.eventId === ev.id && t.kind === 'summary' && t.status !== 'done')
    for (const t of linked) {
      const d = summaryDatesFor(ev.date, store.settings, dayRules())
      store.save('tasks', { id: t.id, target: d.target, due: d.due })
    }
    if (linked.length) toast('Summary deadlines moved with the new date')
  }
  return ev
}

/** How the task lists are sorted (the toggle on the Tasks page): turn-in dates by default. */
export const taskSort = (): TaskSort => store.settings.taskSort || 'turnin'

/** Sorts by turn-in date or deadline, per the toggle; ties go to the earlier real deadline, then priority. */
export function sortByDue(a: Task, b: Task) {
  const mode = taskSort()
  const da = sortDate(a, mode) || '9999-12-31'
  const db = sortDate(b, mode) || '9999-12-31'
  if (da !== db) return da.localeCompare(db)
  const ea = effectiveDue(a) || '9999-12-31'
  const eb = effectiveDue(b) || '9999-12-31'
  if (ea !== eb) return ea.localeCompare(eb)
  const pr = { high: 0, normal: 1, low: 2 }
  return pr[a.priority] - pr[b.priority]
}

export function openTasks(): Task[] {
  return store.list('tasks').filter((t) => t.status !== 'done')
}

export function caseName(id?: string) {
  return id ? store.find('cases', id)?.name : undefined
}

/** Preferred turn-in date for a deadline, from Settings (5 business days before by default). */
export function turnInDate(due: ISODate): ISODate {
  return turnInFor(due, store.settings.turnInBusinessDays, dayRules())
}

/**
 * Sets our IDS due date and moves everything tied to it: discovery requests and the QPO go out the same day,
 * plaintiff's answers to our discovery come due 28 days later, and each gets a preferred turn-in date.
 * Closes the follow-up on plaintiff's initial disclosures. Returns a list of what changed.
 */
export function applyIdsDate(caseId: string | undefined, idsDue: ISODate, explain: string, plaintiffServedOn?: ISODate): string[] {
  const changed: string[] = []
  const open = store.list('tasks').filter((t) => t.caseId === caseId && t.status !== 'done')
  const turn = turnInDate(idsDue)
  const ids = open.find((t) => t.wfKey === 'ids') || open.find((t) => /initial disclosures/i.test(t.title) && !/plaintiff/i.test(t.title) && t.kind !== 'followup')
  if (ids) store.save('tasks', { id: ids.id, due: idsDue, target: turn, targetAuto: true, rule: explain })
  else
    store.save('tasks', {
      caseId,
      title: 'Initial disclosures (IDS)',
      kind: 'deadline',
      category: 'Discovery',
      priority: 'high',
      status: 'open',
      due: idsDue,
      target: turn,
      targetAuto: true,
      wfKey: 'ids',
      assignedOn: todayISO(),
      rule: explain,
    } as Task)
  changed.push('Initial disclosures (IDS)')
  const withIds = `Goes out with our initial disclosures (due ${idsDue}).`
  for (const key of ['disco', 'qpo'] as const) {
    const t = open.find((x) => x.wfKey === key) || open.find((x) => x.kind === 'task' && (key === 'qpo' ? isQpo(x) : /discovery requests/i.test(x.title)))
    if (!t) continue
    store.save('tasks', { id: t.id, due: idsDue, target: turn, targetAuto: true, rule: withIds })
    changed.push(t.title)
  }
  const pd = open.find((x) => x.wfKey === 'pl_disco') || open.find((x) => x.kind === 'followup' && /plaintiff'?s answers to our discovery/i.test(x.title))
  if (pd) {
    const r = computeForward(idsDue, 28, 'days', dayRules())
    store.save('tasks', { id: pd.id, due: r.date, nextFollowUp: r.date, rule: `28 days after our discovery requests go out with the IDS (MCR 2.309(B)(4), 2.310(C)(2), 2.312(B)(1)). ${r.steps.join(' ')}` })
    changed.push(pd.title)
  }
  const pl = open.find((x) => x.wfKey === 'pl_ids') || open.find((x) => x.kind === 'followup' && /plaintiff'?s initial disclosures/i.test(x.title))
  if (pl && plaintiffServedOn) {
    const closed = store.save('tasks', { id: pl.id, status: 'done', completedAt: Date.now(), completedOn: todayISO(), notes: [pl.notes, `Plaintiff served their initial disclosures ${plaintiffServedOn}.`].filter(Boolean).join('\n') })
    changed.push(`${pl.title} (closed)`)
    if (autoDraft(closed, 'done')) changed.push("Time entry drafted: review of plaintiff's initial disclosures")
  }
  return changed
}
