import { describe, expect, it } from 'vitest'
import { carrierMatches, checkEntry, matterFlags, starterLimits } from './billing'
import { draftNarrative, fillTemplate, templateByKey, TEMPLATES, timerNarrative } from './templates'
import type { HourLimit, Task, TimeEntry } from './types'

const entry = (p: Partial<TimeEntry> = {}): TimeEntry =>
  ({
    id: 'e1',
    createdAt: 0,
    updatedAt: 0,
    caseId: 'c1',
    date: '2026-12-10',
    hours: 0.5,
    taskCode: 'L210',
    activityCode: 'A103',
    narrative: "Draft answer and affirmative defenses to plaintiff's complaint.",
    ...p,
  }) as TimeEntry

const kinds = (e: Partial<TimeEntry>, ctx = {}) => checkEntry(e, ctx).map((f) => f.kind)

describe('billing checks', () => {
  it('passes a clean, specific, coded entry', () => {
    expect(kinds(entry())).toEqual([])
  })

  it('flags missing codes', () => {
    expect(kinds(entry({ taskCode: undefined }))).toContain('missing_code')
  })

  it('flags vague narratives', () => {
    expect(kinds(entry({ narrative: 'Research', taskCode: 'L120', activityCode: 'A102' }))).toContain('vague')
    expect(kinds(entry({ narrative: 'Review documents', taskCode: 'L120', activityCode: 'A104' }))).toContain('vague')
  })

  it('flags block billing across different kinds of work, but not draft-and-revise', () => {
    expect(kinds(entry({ narrative: 'Review ER records and draft deposition summary report to carrier.', taskCode: 'L330' }))).toContain('block')
    expect(kinds(entry({ narrative: 'Draft motion; conference with client re: strategy.', taskCode: 'L250' }))).toContain('block')
    expect(kinds(entry({ narrative: 'Prepare for and attend deposition of Dr. Smith.', taskCode: 'L330', activityCode: 'A109' }))).toContain('block')
    expect(kinds(entry({ narrative: 'Draft answer to complaint, paragraphs 41 through 88; e-file answer with the court.' }))).toContain('block')
    expect(kinds(entry({ narrative: "Draft and revise answer and affirmative defenses to plaintiff's complaint." }))).not.toContain('block')
    expect(kinds(entry({ narrative: 'Draft first interrogatories, requests for production and requests for admission to plaintiff.', taskCode: 'L310' }))).not.toContain('block')
  })

  it('flags restricted wording and uses your own list when set', () => {
    expect(kinds(entry({ narrative: 'Phone call with adjuster regarding settlement authority.', taskCode: 'L160', activityCode: 'A106' }))).toContain('restricted')
    expect(kinds(entry({ narrative: 'Phone call with adjuster regarding settlement authority.', taskCode: 'L160', activityCode: 'A106' }), { restrictedWords: ['strategize'] })).not.toContain('restricted')
  })

  it('flags clerical work but not a scheduling order', () => {
    expect(kinds(entry({ narrative: 'E-file answer and proof of service with the court.' }))).toContain('admin')
    expect(kinds(entry({ narrative: 'Organize medical records for expert review.', taskCode: 'L110', activityCode: 'A110' }))).toContain('admin')
    expect(kinds(entry({ narrative: 'Review scheduling order and calculate discovery deadlines.', taskCode: 'L190', activityCode: 'A104' }))).not.toContain('admin')
  })

  it('flags internal conferences, harder over 0.2', () => {
    const f = checkEntry(entry({ narrative: 'Confer with Heidi regarding answer strategy and defenses.', activityCode: 'A105', hours: 0.4 }), { people: ['Heidi Smith'] })
    expect(f.find((x) => x.kind === 'internal')?.text).toMatch(/over 0\.2/)
    expect(kinds(entry({ narrative: 'Correspond with plaintiff\'s counsel regarding deposition dates.', taskCode: 'L330', activityCode: 'A107' }), { people: ["Plaintiff's counsel"] })).not.toContain('internal')
  })

  it('flags a code from the wrong phase and a mismatched activity', () => {
    expect(kinds(entry({ narrative: 'Review and analyze deposition transcript of Nurse Jones.', taskCode: 'L210', activityCode: 'A104' }))).toContain('mismatch')
    expect(kinds(entry({ narrative: 'Attend deposition of Dr. Smith at plaintiff counsel office.', taskCode: 'L330', activityCode: 'A103' }))).toContain('mismatch')
    expect(kinds(entry({ narrative: 'Draft correspondence to adjuster regarding case status.', taskCode: 'L120', activityCode: 'A106' }))).not.toContain('mismatch')
  })

  it('spots duplicates on the same day and case, ignoring drafts', () => {
    const other = entry({ id: 'e2', narrative: "Draft answer and affirmative defenses to plaintiff's complaint" })
    expect(kinds(entry(), { others: [other] })).toContain('duplicate')
    expect(kinds(entry(), { others: [{ ...other, date: '2026-12-09' }] })).not.toContain('duplicate')
    expect(kinds(entry(), { others: [{ ...other, draft: true }] })).not.toContain('duplicate')
  })

  it('applies carrier hour limits per entry and per task', () => {
    const lim: HourLimit = { id: 'l1', carrier: 'Travelers', label: 'Answer', taskCode: 'L210', maxHours: 2, per: 'task' }
    const prior = entry({ id: 'e0', date: '2026-12-08', taskId: 't1', hours: 1.5, narrative: 'Draft answer to complaint, paragraphs 1 through 40.' })
    const flags = checkEntry(entry({ taskId: 't1', hours: 0.8 }), { carrier: 'Travelers Insurance', hourLimits: [lim], others: [prior] })
    expect(flags.find((f) => f.kind === 'cap')?.text).toMatch(/2\.3/)
    expect(kinds(entry({ taskId: 't1', hours: 0.8 }), { carrier: 'Hartford', hourLimits: [lim], others: [prior] })).not.toContain('cap')
    expect(kinds(entry({ hours: 2.5 }), { carrier: 'Anyone', hourLimits: [{ ...lim, carrier: '', per: 'entry' }] })).toContain('cap')
    // The earlier entry was under the limit when it was logged; only the one that goes over is flagged.
    expect(kinds(prior, { carrier: 'Travelers', hourLimits: [lim], others: [entry({ taskId: 't1', hours: 0.8 })] })).not.toContain('cap')
  })

  it("hides warnings you've marked fine", () => {
    expect(kinds(entry({ narrative: 'E-file answer and proof of service with the court.', okFlags: ['admin'] }))).not.toContain('admin')
  })

  it('matches carriers loosely', () => {
    expect(carrierMatches('', 'Anything')).toBe(true)
    expect(carrierMatches('Travelers', 'travelers insurance co.')).toBe(true)
    expect(carrierMatches('Travelers', 'ProAssurance')).toBe(false)
    expect(carrierMatches('Travelers', undefined)).toBe(false)
  })

  it('flags internal conferences over 10% of a matter', () => {
    const list = [entry({ hours: 1.0 }), entry({ id: 'e2', hours: 0.3, activityCode: 'A105' })]
    expect(matterFlags(list)[0]).toMatch(/23%/)
    expect(matterFlags([entry({ hours: 3 }), entry({ id: 'e2', hours: 0.2, activityCode: 'A105' })])).toEqual([])
  })

  it('starter limits are all usable rules', () => {
    let n = 0
    for (const l of starterLimits(() => String(++n))) expect(l.taskCode || l.activityCode || l.words?.length).toBeTruthy()
  })
})

const task = (p: Partial<Task>): Task => ({ id: 't', createdAt: 0, updatedAt: 0, title: 'x', kind: 'task', status: 'done', priority: 'normal', ...p }) as Task

describe('narrative templates', () => {
  it('every built-in template passes its own billing checks (except deliberate blanks)', () => {
    for (const t of TEMPLATES) {
      const narrative = fillTemplate(t.narrative, { name: 'Dr. Smith', who: "plaintiff's counsel", what: 'outstanding medical authorizations' })
      const k = kinds({ id: 'x', date: '2026-12-10', hours: 0.3, narrative, taskCode: t.taskCode, activityCode: t.activityCode })
      expect(k.filter((x) => x !== 'blank'), `${t.key}: ${narrative}`).toEqual([])
    }
  })

  it('drafts the checklist tasks from their templates', () => {
    expect(draftNarrative(task({ wfKey: 'answer', title: 'Answer and affirmative defenses' }), 'done')).toMatchObject({ taskCode: 'L210', activityCode: 'A103', tplKey: 'answer' })
    expect(draftNarrative(task({ wfKey: 'qpo', title: 'Stipulated QPO' }), 'qpo_finished')?.tplKey).toBe('qpo')
    expect(draftNarrative(task({ wfKey: 'qpo', title: 'Stipulated QPO' }), 'qpo_sent')?.activityCode).toBe('A107')
    expect(draftNarrative(task({ kind: 'summary', title: 'Deposition summary report — Dr. Smith' }), 'done')?.narrative).toBe('Draft report to carrier summarizing deposition testimony of Dr. Smith.')
    expect(draftNarrative(task({ title: "Answer plaintiff's interrogatories and requests to produce", kind: 'deadline' }), 'done')?.narrative).toBe("Draft defendant's answers to plaintiff's interrogatories and requests to produce.")
  })

  it('drafts follow-ups with the right activity code and wording', () => {
    const fu = task({ kind: 'followup', title: 'Signed medical authorizations', waitingOn: "Plaintiff's counsel" })
    expect(draftNarrative(fu, 'followup_sent')).toMatchObject({ narrative: "Correspond with plaintiff's counsel regarding signed medical authorizations.", activityCode: 'A107' })
    expect(draftNarrative({ ...fu, waitingOn: 'Adjuster Kim' }, 'followup_sent')?.activityCode).toBe('A106')
    expect(draftNarrative({ ...fu, waitingOn: 'Dr. Patel' }, 'followup_sent')?.narrative).toBe('Correspond with Dr. Patel regarding signed medical authorizations.')
    expect(draftNarrative(task({ kind: 'followup', wfKey: 'qpo_followup', title: 'Signed QPO back' }), 'followup_sent')?.tplKey).toBe('qpo_followup')
  })

  it('skips admin tasks, date trackers and closed generic follow-ups', () => {
    expect(draftNarrative(task({ title: 'Update time sheets', category: 'Admin' }), 'done')).toBeUndefined()
    expect(draftNarrative(task({ kind: 'deadline', title: 'Appeal deadline — Order denying MSD' }), 'done')).toBeUndefined()
    expect(draftNarrative(task({ kind: 'followup', title: 'Records from Beaumont' }), 'done')).toBeUndefined()
  })

  it('uses the title for other tasks, with suggested codes', () => {
    expect(draftNarrative(task({ title: 'Review ER records re: catheter timing for Heidi' }), 'done')).toMatchObject({ narrative: 'Review ER records re: catheter timing for Heidi.', activityCode: 'A104' })
  })

  it('your edits to a template win', () => {
    const o = { answer: { narrative: 'Draft answer.', taskCode: 'L210', activityCode: 'A103' } }
    expect(templateByKey('answer', o)?.narrative).toBe('Draft answer.')
    expect(draftNarrative(task({ wfKey: 'answer', title: 'Answer' }), 'done', o)?.narrative).toBe('Draft answer.')
  })
})

describe('task timers', () => {
  it('start with the narrative and codes for the work the task is about', () => {
    expect(timerNarrative(task({ wfKey: 'answer', title: 'Answer and affirmative defenses', status: 'open' }))).toMatchObject({ tplKey: 'answer', taskCode: 'L210', activityCode: 'A103' })
    expect(timerNarrative(task({ wfKey: 'qpo', title: 'Stipulated QPO', status: 'open' })).tplKey).toBe('qpo')
    expect(timerNarrative(task({ wfKey: 'qpo', title: 'Stipulated QPO', status: 'waiting', finishedOn: '2026-12-09', approvedOn: '2026-12-10' })).tplKey).toBe('qpo_send')
    expect(timerNarrative(task({ kind: 'followup', title: 'Signed medical authorizations', waitingOn: "Plaintiff's counsel", status: 'waiting' })).narrative).toBe("Correspond with plaintiff's counsel regarding signed medical authorizations.")
  })
  it('fall back to the task title for everything else, even admin-tagged tasks', () => {
    expect(timerNarrative(task({ title: 'Review ER records re: catheter timing', status: 'open' }))).toMatchObject({ narrative: 'Review ER records re: catheter timing.', activityCode: 'A104' })
    expect(timerNarrative(task({ title: 'Prepare exhibit binder for case evaluation', category: 'Admin', status: 'open' })).narrative).toBe('Prepare exhibit binder for case evaluation.')
  })
})

describe('ALL CAPS narratives', () => {
  const samples: Partial<TimeEntry>[] = [
    entry(),
    entry({ narrative: 'Review file.' }),
    entry({ narrative: 'Draft motion in limine; review deposition transcript of Dr. Desai.', taskCode: 'L430', activityCode: 'A103' }),
    entry({ narrative: 'Conference with Heidi re: strategy for expert depositions.', activityCode: 'A105', hours: 0.4 }),
    entry({ narrative: 'E-file answer with the court and calendar deadlines.' }),
    entry({ narrative: 'Draft answer to [complaint] paragraphs.' }),
    entry({ narrative: 'Review ER records re: timing of catheter insertion.', taskCode: 'L210', activityCode: 'A104' }),
  ]
  it('raises the same billing warnings in caps as in mixed case', () => {
    const ctx = { people: ['Heidi Smith'] }
    for (const e of samples) expect(kinds({ ...e, narrative: e.narrative!.toUpperCase() }, ctx)).toEqual(kinds(e, ctx))
  })
})
