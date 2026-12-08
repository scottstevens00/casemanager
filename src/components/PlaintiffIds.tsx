import { CalendarCheck, FileCheck2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { applyIdsDate, dayRules, turnInDate } from '../lib/actions'
import { addDays, fmtLong, isISODate, todayISO } from '../lib/dates'
import { computeForward } from '../lib/dates'
import { useStore } from '../lib/store'
import { closeDialog, toast } from '../lib/ui'
import { idsOptions } from '../lib/workflows'
import { Field, Modal } from './ui'

type Pick = 'later' | 'answer' | 'plaintiff' | 'other'

/**
 * "Received plaintiff's initial disclosures": shows when our IDS are due based on our answer and based on
 * plaintiff's disclosures, uses the later one unless you pick another date, then moves everything tied to it.
 */
export function PlaintiffIdsDialog({ caseId: initialCase }: { caseId?: string }) {
  const s = useStore()
  const [caseId, setCaseId] = useState(initialCase || '')
  const c = s.find('cases', caseId)
  const [receivedOn, setReceivedOn] = useState(todayISO())
  const [answeredOn, setAnsweredOn] = useState(c?.answeredOn || '')
  const [pick, setPick] = useState<Pick>('later')
  const [other, setOther] = useState('')

  const open = s.list('tasks').filter((t) => t.caseId === caseId && t.status !== 'done')
  const idsTask = open.find((t) => t.wfKey === 'ids') || open.find((t) => /initial disclosures/i.test(t.title) && !/plaintiff/i.test(t.title) && t.kind !== 'followup')
  const ctx = { settings: s.settings, rules: dayRules() }
  const opts = useMemo(
    () => (isISODate(receivedOn) ? idsOptions(receivedOn, isISODate(answeredOn) ? answeredOn : undefined, idsTask?.due, ctx) : undefined),
    [receivedOn, answeredOn, idsTask?.due, s.settings],
  )

  const chosen = !opts
    ? undefined
    : pick === 'other'
      ? isISODate(other)
        ? { date: other, rule: 'Date you chose.' }
        : undefined
      : pick === 'answer'
        ? opts.fromAnswer
        : pick === 'plaintiff'
          ? opts.fromPlaintiff
          : opts.later === 'answer'
            ? opts.fromAnswer
            : opts.fromPlaintiff

  const deps = {
    disco: open.find((t) => t.wfKey === 'disco') || open.find((t) => t.kind === 'task' && /discovery requests/i.test(t.title)),
    qpo: open.find((t) => t.wfKey === 'qpo') || open.find((t) => t.kind === 'task' && /stipulated qpo/i.test(t.title) && !/signed/i.test(t.title)),
    plDisco: open.find((t) => t.wfKey === 'pl_disco') || open.find((t) => t.kind === 'followup' && /plaintiff'?s answers to our discovery/i.test(t.title)),
    plIds: open.find((t) => t.wfKey === 'pl_ids') || open.find((t) => t.kind === 'followup' && /plaintiff'?s initial disclosures/i.test(t.title)),
  }

  const save = () => {
    if (!chosen) return toast('Pick a date', 'warn')
    const label =
      pick === 'other'
        ? 'Date you chose'
        : (pick === 'later' ? opts!.later : pick) === 'answer'
          ? 'Based on our answer'
          : "Based on plaintiff's initial disclosures"
    const explain = `${label}: ${fmtLong(chosen.date)}. ${chosen.rule}${
      opts?.fromAnswer && pick !== 'answer' ? ` (Based on our answer it would be ${fmtLong(opts.fromAnswer.date)}.)` : ''
    }`
    if (caseId && isISODate(answeredOn) && answeredOn !== c?.answeredOn) s.save('cases', { id: caseId, answeredOn })
    const changed = applyIdsDate(caseId || undefined, chosen.date, explain, receivedOn)
    closeDialog()
    toast(`IDS due ${fmtLong(chosen.date)} · turn in ${fmtLong(turnInDate(chosen.date))} · updated ${changed.length} item${changed.length === 1 ? '' : 's'}`)
  }

  const Choice = ({ value, title, date, detail }: { value: Pick; title: string; date?: string; detail?: string }) => (
    <label className="draft" style={{ cursor: 'pointer' }}>
      <input type="radio" name="ids-pick" checked={pick === value} onChange={() => setPick(value)} style={{ width: 16, height: 16, marginTop: 3, accentColor: 'var(--blue)' }} />
      <div className="grow">
        <div>
          <b>{title}</b>
          {date && <> — {fmtLong(date)}</>}
        </div>
        {detail && <div className="small muted" style={{ marginTop: 2 }}>{detail}</div>}
      </div>
    </label>
  )

  const turn = chosen ? turnInDate(chosen.date) : undefined
  const resp = chosen ? computeForward(chosen.date, 28, 'days', dayRules()).date : undefined

  return (
    <Modal
      title="Plaintiff's initial disclosures received"
      size="wide"
      icon={<FileCheck2 size={18} color="var(--blue)" />}
      footer={
        <>
          <button className="btn" onClick={closeDialog}>
            Cancel
          </button>
          <div className="spacer" />
          <button className="btn primary" disabled={!chosen} onClick={save}>
            Set IDS date{chosen ? ` to ${fmtLong(chosen.date)}` : ''}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Case">
          <select
            className="select"
            value={caseId}
            onChange={(e) => {
              setCaseId(e.target.value)
              setAnsweredOn(s.find('cases', e.target.value)?.answeredOn || '')
            }}
          >
            <option value="">— Choose the case —</option>
            {s.list('cases')
              .filter((x) => x.status !== 'closed')
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Date plaintiff served their initial disclosures">
          <input className="input" type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
        </Field>
        <Field label="Date our answer was filed" help={c?.answeredOn ? 'From when you logged “Answer filed.”' : idsTask?.due ? `Not on file — using the current IDS date (${fmtLong(idsTask.due)}) until you add it.` : 'Add it to compare against the court rule.'}>
          <input className="input" type="date" value={answeredOn} onChange={(e) => setAnsweredOn(e.target.value)} />
        </Field>
      </div>

      {opts && (
        <div className="card card-body" style={{ marginTop: 14, background: 'var(--bg)' }}>
          {opts.fromAnswer ? (
            <div style={{ marginBottom: 6 }}>
              <b>Based on your answer</b>
              {isISODate(answeredOn) ? ` (filed ${fmtLong(answeredOn)})` : ''}, your initial disclosures are due <b>{fmtLong(opts.fromAnswer.date)}</b>.
            </div>
          ) : (
            <div className="muted" style={{ marginBottom: 6 }}>
              Add the answer date to see the date based on your answer.
            </div>
          )}
          <div style={{ marginBottom: 10 }}>
            <b>Based on plaintiff's initial disclosures</b> (served {fmtLong(receivedOn)}), your initial disclosures are due <b>{fmtLong(opts.fromPlaintiff.date)}</b>.
          </div>
          <div className="banner blue" style={{ margin: 0 }}>
            <CalendarCheck size={16} />
            <span>
              The later date is <b>{fmtLong(opts.laterDate)}</b>
              {opts.fromAnswer && opts.fromAnswer.date === opts.fromPlaintiff.date ? ' (both come out the same)' : opts.later === 'answer' ? ' (based on your answer)' : " (based on plaintiff's disclosures)"} — that's the one Case Manager will use unless you pick another.
            </span>
          </div>
        </div>
      )}

      {opts && (
        <div style={{ marginTop: 12 }}>
          <div className="label" style={{ marginBottom: 4 }}>
            Use this IDS date
          </div>
          <Choice value="later" title="The later date (recommended)" date={opts.laterDate} />
          {opts.fromAnswer && <Choice value="answer" title="Based on your answer" date={opts.fromAnswer.date} detail="MCR 2.302(A)(5)(b)(ii): later of 28 days after our answer or 14 days after plaintiff's disclosures were due." />}
          <Choice
            value="plaintiff"
            title="Based on plaintiff's initial disclosures"
            date={opts.fromPlaintiff.date}
            detail="14 days after plaintiff served theirs. The rule counts 14 days from when plaintiff's were due, not when they were served."
          />
          <label className="draft" style={{ cursor: 'pointer', alignItems: 'center' }}>
            <input type="radio" name="ids-pick" checked={pick === 'other'} onChange={() => setPick('other')} style={{ width: 16, height: 16, accentColor: 'var(--blue)' }} />
            <b>A different date</b>
            <input
              className="input"
              type="date"
              style={{ width: 170 }}
              value={other}
              min={addDays(receivedOn || todayISO(), 0)}
              onChange={(e) => {
                setOther(e.target.value)
                setPick('other')
              }}
            />
          </label>
        </div>
      )}

      {chosen && (
        <div style={{ marginTop: 12 }}>
          <div className="label" style={{ marginBottom: 6 }}>
            What this updates
          </div>
          <table className="table small">
            <tbody>
              <tr>
                <td>
                  <b>Initial disclosures (IDS)</b>
                  {!idsTask && <span className="muted"> — new task</span>}
                </td>
                <td className="nowrap">Due {fmtLong(chosen.date)}</td>
                <td className="nowrap" style={{ color: 'var(--gold)', fontWeight: 600 }}>
                  Turn in {fmtLong(turn)}
                </td>
              </tr>
              {deps.disco && (
                <tr>
                  <td>Discovery requests to plaintiff</td>
                  <td className="nowrap">Due {fmtLong(chosen.date)}</td>
                  <td className="nowrap" style={{ color: 'var(--gold)', fontWeight: 600 }}>
                    Turn in {fmtLong(turn)}
                  </td>
                </tr>
              )}
              {deps.qpo && (
                <tr>
                  <td>Stipulated QPO</td>
                  <td className="nowrap">Due {fmtLong(chosen.date)}</td>
                  <td className="nowrap" style={{ color: 'var(--gold)', fontWeight: 600 }}>
                    Turn in {fmtLong(turn)}
                  </td>
                </tr>
              )}
              {deps.plDisco && (
                <tr>
                  <td>Plaintiff's answers to our discovery</td>
                  <td className="nowrap">Due {fmtLong(resp)}</td>
                  <td className="muted">28 days after our requests</td>
                </tr>
              )}
              {deps.plIds && (
                <tr>
                  <td>{deps.plIds.title}</td>
                  <td colSpan={2} className="muted">
                    Closed — received {fmtLong(receivedOn)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="tiny muted" style={{ marginBottom: 0 }}>
            Turn-in dates are {s.settings.turnInBusinessDays} business days before the due date (change this in Settings). The QPO follow-up starts {s.settings.qpoFollowUpBusinessDays} business days after you mark the QPO sent.
          </p>
        </div>
      )}
    </Modal>
  )
}
