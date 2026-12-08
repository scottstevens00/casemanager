import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from './types'
import { idsOptions, turnIn, withTurnIn, workflowById } from './workflows'

const ctx = { settings: DEFAULT_SETTINGS, rules: {}, caseType: 'Medical malpractice' }

describe('new case checklist', () => {
  it('builds the second-chair checklist with dates', () => {
    const wf = workflowById('new_case')!
    const v = { ...wf.defaults!(ctx), assignedOn: '2026-11-13', servedOn: '2026-11-10', method: 'personal', aomFiled: '2026-11-02' }
    const d = wf.build(v, ctx)
    const by = (k: string) => d.find((x) => x.key === k)!.task!
    expect(d.map((x) => x.key)).toEqual(['sol_memo', 'answer', 'ids', 'disco', 'qpo', 'amd', 'mil'])
    expect(by('answer').due).toBe('2026-12-01') // 21 days after 11/10
    expect(by('ids').due).toBe('2026-12-29') // later of 12/1+28 or plaintiff's (12/15)+14
    expect(by('disco').due).toBe('2026-12-29') // with the IDS
    expect(by('qpo').due).toBe('2026-12-29')
    expect(by('amd').due).toBe('2027-02-01') // 91 days after 11/2 = Sun 1/31 -> Mon 2/1
    expect(by('mil').due).toBeUndefined()
    expect(by('sol_memo').givenDue).toBe('2026-11-20')
    expect(by('sol_memo').due).toBeUndefined()
    expect(by('answer').wfKey).toBe('answer')
  })
  it('works before service is known', () => {
    const wf = workflowById('new_case')!
    const d = wf.build({ assignedOn: '2026-11-13', medmal: '' }, { ...ctx, caseType: 'Premises liability' })
    expect(d.map((x) => x.key)).toEqual(['sol_memo', 'answer', 'ids', 'disco', 'qpo', 'mil'])
    expect(d[1].task!.due).toBeUndefined()
  })
  it('answer filed marks the answer done and shares checklist keys', () => {
    const d = workflowById('answer_filed')!.build({ answeredOn: '2026-11-13' }, ctx)
    expect(d[0]).toMatchObject({ type: 'complete', wfKey: 'answer' })
    expect(d.filter((x) => x.task?.wfKey).map((x) => x.task!.wfKey)).toEqual(['pl_ids', 'ids', 'disco', 'qpo', 'pl_disco'])
    const ids = d.find((x) => x.task?.wfKey === 'ids')!.task!
    // Answer 11/13: plaintiff's IDS due 11/27 (holiday) -> 11/30; ours = later of 12/11 or 12/14
    expect(ids.due).toBe('2026-12-14')
  })
})

describe("plaintiff's initial disclosures received", () => {
  it('compares the date based on our answer with the date based on plaintiff, and picks the later', () => {
    const o = idsOptions('2026-12-08', '2026-11-13', undefined, ctx)
    expect(o.fromAnswer!.date).toBe('2026-12-14') // later of 12/11 or plaintiff's due (11/30) + 14
    expect(o.fromPlaintiff.date).toBe('2026-12-22') // 14 days after 12/8
    expect(o.later).toBe('plaintiff')
    expect(o.laterDate).toBe('2026-12-22')
  })
  it('uses the answer date when plaintiff served early', () => {
    const o = idsOptions('2026-11-20', '2026-11-13', undefined, ctx)
    expect(o.fromPlaintiff.date).toBe('2026-12-04')
    expect(o.later).toBe('answer')
    expect(o.laterDate).toBe('2026-12-14')
  })
  it('falls back to the IDS date already on file when no answer date is known', () => {
    const o = idsOptions('2026-11-20', undefined, '2026-12-14', ctx)
    expect(o.fromAnswer!.date).toBe('2026-12-14')
  })
})

describe('turn-in dates', () => {
  it('adds a turn-in date 5 business days before each calculated deadline', () => {
    const d = withTurnIn(workflowById('answer_filed')!.build({ answeredOn: '2026-11-13' }, ctx), ctx)
    const ids = d.find((x) => x.task?.wfKey === 'ids')!.task!
    expect(ids.due).toBe('2026-12-14')
    expect(ids.target).toBe('2026-12-07')
    // QPO and discovery requests share the IDS date and turn-in
    for (const k of ['disco', 'qpo']) {
      const t = d.find((x) => x.task?.wfKey === k)!.task!
      expect([t.due, t.target]).toEqual(['2026-12-14', '2026-12-07'])
    }
    // follow-ups don't get a turn-in date
    expect(d.find((x) => x.task?.wfKey === 'pl_ids')!.task!.target).toBeUndefined()
    // plaintiff's answers to our discovery: 28 days after our requests go out with the IDS
    expect(d.find((x) => x.task?.wfKey === 'pl_disco')!.task!.due).toBe('2027-01-11')
  })
  it('skips holidays counting back', () => {
    expect(turnIn('2026-11-30', ctx)).toBe('2026-11-19') // 11/25, 24, 23, 20, 19 — skips Thanksgiving Thu/Fri
  })
})
