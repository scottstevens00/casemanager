import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from './types'
import { workflowById } from './workflows'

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
    expect(by('disco').due).toBe('2026-12-01')
    expect(by('qpo').due).toBe('2026-12-01')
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
    expect(d.filter((x) => x.task?.wfKey).map((x) => x.task!.wfKey)).toEqual(['disco', 'qpo', 'qpo_followup', 'pl_ids', 'ids'])
    const ids = d.find((x) => x.task?.wfKey === 'ids')!.task!
    // Answer 11/13: plaintiff's IDS due 11/27 (holiday) -> 11/30; ours = later of 12/11 or 12/14
    expect(ids.due).toBe('2026-12-14')
  })
})

describe("plaintiff's initial disclosures received", () => {
  const wf = workflowById('pl_disclosures_received')!
  it('recalculates our IDS from when plaintiff served theirs, and compares to the rule', () => {
    const v: Record<string, string> = { ...wf.defaults!({ ...ctx, answeredOn: '2026-11-13' }), receivedOn: '2026-12-08' }
    expect(v.answeredOn).toBe('2026-11-13')
    const d = wf.build(v, ctx)
    expect(d[0]).toMatchObject({ type: 'complete', wfKey: 'pl_ids' })
    const ids = d[1].task!
    expect(ids.wfKey).toBe('ids')
    expect(ids.due).toBe('2026-12-22') // 14 days after 12/8
    expect(ids.rule).toMatch(/after the court-rule deadline of Mon, December 14, 2026/)
  })
  it('can use the court-rule deadline instead', () => {
    const d = wf.build({ receivedOn: '2026-11-20', basis: 'rule', answeredOn: '2026-11-13' }, ctx)
    expect(d[1].task!.due).toBe('2026-12-14')
  })
  it('can just close the follow-up', () => {
    const d = wf.build({ receivedOn: '2026-11-20', basis: 'none' }, ctx)
    expect(d.map((x) => x.type)).toEqual(['complete'])
  })
})
