// Things that go out to opposing counsel only after your supervising attorney signs off (the stipulated QPO).
// Three steps: you finish it, the attorney gives the green light, then you send it. Only sending starts the
// follow-up for the signed copy.

import type { Case, Task } from './types'

export type SendStage = 'drafting' | 'awaiting_ok' | 'ready' | 'sent'

export const isQpo = (t: Pick<Task, 'wfKey' | 'kind' | 'title'>) =>
  t.wfKey === 'qpo' || (t.kind === 'task' && /stipulated qpo/i.test(t.title) && !/signed/i.test(t.title))

export function sendStage(t: Pick<Task, 'status' | 'finishedOn' | 'approvedOn'>): SendStage {
  if (t.status === 'done') return 'sent'
  if (t.approvedOn) return 'ready'
  if (t.finishedOn) return 'awaiting_ok'
  return 'drafting'
}

/** Finished and waiting on the OK, or approved and waiting to go out. */
export const inSignOff = (t: Task) => isQpo(t) && t.status !== 'done' && !!t.finishedOn

/** Who gives the green light: whoever approved it, else whoever assigned it, else the case's supervising attorney. */
export const approverFor = (t: Pick<Task, 'assignedBy' | 'approvedBy'>, c?: Pick<Case, 'partner'>) =>
  t.approvedBy || t.assignedBy || c?.partner || undefined

export const firstName = (n?: string) => n?.trim().split(/\s+/)[0] || ''

/** "Finished — waiting on Heidi's OK", "Heidi approved — ready to send", "Sent"; undefined while drafting. */
export function stageText(t: Task, c?: Case): string | undefined {
  if (!isQpo(t)) return undefined
  const who = firstName(approverFor(t, c))
  switch (sendStage(t)) {
    case 'awaiting_ok':
      return who ? `Finished — waiting on ${who}'s OK` : 'Finished — waiting on approval'
    case 'ready':
      return `${who ? who + ' approved' : 'Approved'} — ready to send`
    case 'sent':
      return 'Sent'
    default:
      return undefined
  }
}
