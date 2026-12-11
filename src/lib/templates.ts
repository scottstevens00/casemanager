// Narrative templates: carrier-friendly wording plus UTBMS codes for the work you do over and over.
// Finishing a checklist task drafts a time entry from its template; you only add the hours.

import type { NarrativeTemplate, Task } from './types'
import { isQpo } from './sendout'
import { suggestCodes } from './utbms'

export interface TemplateDef extends NarrativeTemplate {
  key: string
  label: string
}

/** Built-in templates. Settings can override the wording and codes of any of them. */
export const TEMPLATES: TemplateDef[] = [
  { key: 'sol_memo', label: 'SOL memo', narrative: 'Draft memorandum analyzing statute of limitations, notice of intent and tolling dates.', taskCode: 'L120', activityCode: 'A103' },
  { key: 'answer', label: 'Answer and affirmative defenses', narrative: "Draft answer and affirmative defenses to plaintiff's complaint.", taskCode: 'L210', activityCode: 'A103' },
  { key: 'ids', label: 'Initial disclosures (ours)', narrative: "Draft defendant's initial disclosures under MCR 2.302(A).", taskCode: 'L310', activityCode: 'A103' },
  { key: 'disco', label: 'Discovery requests to plaintiff', narrative: 'Draft first interrogatories, requests for production and requests for admission to plaintiff.', taskCode: 'L310', activityCode: 'A103' },
  { key: 'qpo', label: 'Stipulated QPO — drafted', narrative: "Draft stipulated qualified protective order with cover letter to plaintiff's counsel.", taskCode: 'L250', activityCode: 'A103' },
  { key: 'qpo_send', label: 'Stipulated QPO — sent', narrative: "Correspond with plaintiff's counsel regarding stipulated qualified protective order for medical records.", taskCode: 'L250', activityCode: 'A107' },
  { key: 'qpo_signed', label: 'Signed QPO received', narrative: "Review stipulated qualified protective order signed by plaintiff's counsel.", taskCode: 'L250', activityCode: 'A104' },
  { key: 'amd', label: 'Affidavit of meritorious defense', narrative: 'Draft affidavit of meritorious defense for review and signature by defense expert.', taskCode: 'L130', activityCode: 'A103' },
  { key: 'mil', label: 'Motion in limine', narrative: 'Draft motion in limine to exclude [evidence or testimony].', taskCode: 'L430', activityCode: 'A103' },
  { key: 'summary_dep', label: 'Deposition summary report', narrative: 'Draft report to carrier summarizing deposition testimony of {name}.', taskCode: 'L330', activityCode: 'A103' },
  { key: 'summary_meeting', label: 'Meeting summary report', narrative: 'Draft report to carrier summarizing meeting with {name}.', taskCode: 'L120', activityCode: 'A103' },
  { key: 'pl_ids', label: "Plaintiff's initial disclosures received", narrative: "Review plaintiff's initial disclosures and witness list.", taskCode: 'L310', activityCode: 'A104' },
  { key: 'pl_disco', label: "Plaintiff's discovery answers received", narrative: "Review plaintiff's answers to defendant's interrogatories and requests for production.", taskCode: 'L310', activityCode: 'A104' },
  { key: 'disc_responses', label: "Answers to plaintiff's discovery", narrative: "Draft defendant's answers to plaintiff's {what}.", taskCode: 'L310', activityCode: 'A103' },
  { key: 'case_eval', label: 'Case evaluation summary', narrative: 'Draft case evaluation summary with supporting exhibits.', taskCode: 'L160', activityCode: 'A103' },
  { key: 'followup', label: 'Follow-up letter or email', narrative: 'Correspond with {who} regarding {what}.', taskCode: 'L190', activityCode: 'A108' },
  { key: 'qpo_followup', label: 'Follow-up on the signed QPO', narrative: "Correspond with plaintiff's counsel regarding status of signed stipulated qualified protective order.", taskCode: 'L250', activityCode: 'A107' },
  { key: 'pl_ids_followup', label: "Follow-up on plaintiff's initial disclosures", narrative: "Correspond with plaintiff's counsel regarding plaintiff's outstanding initial disclosures.", taskCode: 'L310', activityCode: 'A107' },
  { key: 'pl_disco_followup', label: "Follow-up on plaintiff's discovery answers", narrative: "Correspond with plaintiff's counsel regarding plaintiff's outstanding answers to discovery.", taskCode: 'L310', activityCode: 'A107' },
  { key: 'depo_attend', label: 'Attend deposition', narrative: 'Attend deposition of {name}.', taskCode: 'L330', activityCode: 'A109' },
  { key: 'depo_prep', label: 'Prepare for deposition', narrative: 'Plan and prepare for deposition of [deponent], including outline of examination topics.', taskCode: 'L330', activityCode: 'A101' },
  { key: 'hearing_attend', label: 'Attend hearing', narrative: 'Attend hearing on {name}.', taskCode: 'L450', activityCode: 'A109' },
  { key: 'records_review', label: 'Medical records review', narrative: 'Review [facility] medical records regarding [issue].', taskCode: 'L110', activityCode: 'A104' },
]

export function templateByKey(key: string | undefined, overrides: Record<string, NarrativeTemplate> = {}): TemplateDef | undefined {
  const base = TEMPLATES.find((t) => t.key === key)
  if (!base) return undefined
  const o = overrides[base.key]
  return o ? { ...base, ...o, key: base.key, label: base.label } : base
}

/** Fills {name}, {who}, {what} placeholders. Unknown ones become [brackets] so the blank gets flagged. */
export function fillTemplate(narrative: string, vars: Record<string, string | undefined>): string {
  return narrative.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k]?.trim()
    return v ? v : `[${k}]`
  })
}

/** The step that just happened to a task. */
export type DraftStep = 'done' | 'qpo_finished' | 'qpo_sent' | 'followup_sent'

// Role and common words that read wrong capitalized mid-sentence ("regarding Stipulated QPO letter"). Names stay as typed.
const COMMON_FIRST = new Set(
  "plaintiff plaintiff's plaintiffs defense defendant defendant's opposing adjuster carrier client insured court clerk expert signed stipulated letter request requests records medical subpoena status proposed draft response responses authorization authorizations deposition discovery answers interrogatories the our their".split(' '),
)
const lcFirst = (s: string) => {
  const first = s.split(/\s+/)[0] || ''
  return COMMON_FIRST.has(first.toLowerCase()) ? s[0].toLowerCase() + s.slice(1) : s
}

/** Who you're writing to decides the UTBMS activity code. */
export function commActivity(who?: string): string {
  if (!who) return 'A108'
  if (/counsel|attorney|lawyer|law firm/i.test(who)) return 'A107'
  if (/adjuster|carrier|client|insured|claims?/i.test(who)) return 'A106'
  return 'A108'
}

/** Picks the template for a task and the step that happened, with the values to fill it. */
export function templateFor(t: Task, step: DraftStep): { key: string; vars: Record<string, string | undefined> } | undefined {
  const title = t.title.trim()
  if (step === 'qpo_finished') return { key: 'qpo', vars: {} }
  if (step === 'qpo_sent') return { key: 'qpo_send', vars: {} }
  if (step === 'followup_sent') {
    if (t.wfKey === 'qpo_followup') return { key: 'qpo_followup', vars: {} }
    if (t.wfKey === 'pl_ids') return { key: 'pl_ids_followup', vars: {} }
    if (t.wfKey === 'pl_disco') return { key: 'pl_disco_followup', vars: {} }
    return { key: 'followup', vars: { who: t.waitingOn ? lcFirst(t.waitingOn) : undefined, what: lcFirst(title.replace(/\.$/, '')) } }
  }
  // step === 'done'
  if (t.kind === 'summary') {
    const name = title.split(/\s+[—–-]\s+/).slice(1).join(' — ') || undefined
    return { key: /^deposition/i.test(title) ? 'summary_dep' : 'summary_meeting', vars: { name } }
  }
  if (t.wfKey === 'qpo_followup') return { key: 'qpo_signed', vars: {} }
  if (t.wfKey && ['sol_memo', 'answer', 'ids', 'disco', 'amd', 'mil', 'pl_ids', 'pl_disco'].includes(t.wfKey)) return { key: t.wfKey, vars: {} }
  if (/^answer plaintiff'?s\s+/i.test(title)) return { key: 'disc_responses', vars: { what: title.replace(/^answer plaintiff'?s\s+/i, '').replace(/\s*\(.*\)\s*$/, '') } }
  if (/case evaluation summary/i.test(title)) return { key: 'case_eval', vars: {} }
  return undefined
}

export interface DraftNarrative {
  narrative: string
  taskCode?: string
  activityCode?: string
  tplKey?: string
}

/** Narrative and codes for the time entry drafted when a task reaches a step. Undefined = nothing to bill. */
export function draftNarrative(t: Task, step: DraftStep, overrides: Record<string, NarrativeTemplate> = {}): DraftNarrative | undefined {
  if (t.category === 'Admin') return undefined
  const pick = templateFor(t, step)
  if (pick) {
    const tpl = templateByKey(pick.key, overrides)
    if (tpl) {
      // The generic follow-up picks its activity code from who you wrote to, unless you've set your own.
      const activityCode = tpl.key === 'followup' && !overrides.followup ? commActivity(t.waitingOn) : tpl.activityCode
      return { narrative: fillTemplate(tpl.narrative, pick.vars), taskCode: tpl.taskCode, activityCode, tplKey: tpl.key }
    }
  }
  if (step !== 'done') return undefined
  // Deadlines that only track a date ("Appeal deadline — …") have no work of their own.
  if (t.kind === 'deadline' && /deadline/i.test(t.title)) return undefined
  if (t.kind === 'followup') return undefined
  const narrative = t.title.trim().replace(/\s*\(.*?\)\s*$/, '').replace(/([^.])$/, '$1.')
  return { narrative, ...suggestCodes(narrative) }
}

/** Narrative and codes for a timer started on a task: the work the task's next step is about. */
export function timerNarrative(t: Task, overrides: Record<string, NarrativeTemplate> = {}): DraftNarrative {
  // The QPO's work changes by stage: drafting it, then sending it once it's approved.
  const qpoStage = isQpo(t) ? (t.approvedOn ? 'qpo_sent' : 'qpo_finished') : undefined
  const step: DraftStep = qpoStage || (t.kind === 'followup' ? 'followup_sent' : 'done')
  const d = draftNarrative({ ...t, category: t.category === 'Admin' ? undefined : t.category }, step, overrides)
  if (d) return d
  const narrative = t.title.trim().replace(/([^.])$/, '$1.')
  return { narrative, ...suggestCodes(narrative) }
}
