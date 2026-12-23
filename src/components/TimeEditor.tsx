import { Copy, AlertTriangle, CalendarPlus, Check as CheckIcon, Link2, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { fmtShort, todayISO } from '../lib/dates'
import { flagsFor, firmPeople } from '../lib/billingctx'
import { copyForTabs3 } from '../lib/platform'
import { useStore } from '../lib/store'
import { continueEntry, partsOf, unlink } from '../lib/links'
import { billCaps, capsValue } from '../lib/caps'
import { fmtElapsed } from '../lib/timer'
import { templateByKey, TEMPLATES } from '../lib/templates'
import type { TimeEntry } from '../lib/types'
import { closeDialog, confirmAction, toast } from '../lib/ui'
import { ACTIVITY_CODES, roundTenth, suggestCodes, TASK_CODES } from '../lib/utbms'
import { Field, Modal } from './ui'

const CONTENT: (keyof TimeEntry)[] = ['caseId', 'date', 'hours', 'taskCode', 'activityCode', 'narrative']

export function TimeEditor({ id, draft }: { id?: string; draft?: Partial<TimeEntry> }) {
  const s = useStore()
  const existing = id ? s.find('time', id) : undefined
  const isDraft = !!existing?.draft
  const [t, setT] = useState<Partial<TimeEntry>>(() => {
    if (existing) return { ...existing, narrative: billCaps(existing.narrative) }
    const base: Partial<TimeEntry> = { date: todayISO(), hours: 0.1, ...draft, narrative: billCaps(draft?.narrative) }
    if (base.narrative && !base.taskCode) Object.assign(base, suggestCodes(base.narrative))
    return base
  })
  // A drafted entry starts with the hours blank so you fill them in.
  const [hoursText, setHoursText] = useState(isDraft ? '' : String(t.hours ?? 0.1))
  const set = (p: Partial<TimeEntry>) => setT((x) => ({ ...x, ...p }))
  const people = useMemo(() => firmPeople(), [])
  const hours = Number(hoursText) || 0
  const flags = flagsFor({ ...t, hours }, s.list('time'), people)
  const tpls = s.settings.templates || {}

  const save = () => {
    if (!t.narrative?.trim()) return toast('Add a narrative', 'warn')
    if (!hours) return toast('Add the hours', 'warn')
    const h = roundTenth(hours)
    const data = { ...t, hours: h, narrative: t.narrative.trim(), draft: false } as TimeEntry
    // Changing a reviewed entry sends it back through pre-bill review.
    if (existing?.reviewedOn && CONTENT.some((k) => existing[k] !== data[k])) data.reviewedOn = undefined
    s.save('time', data)
    closeDialog()
    toast(`Logged ${h.toFixed(1)} hr${flags.length ? ` · ${flags.length} billing warning${flags.length > 1 ? 's' : ''}` : ''}`, flags.length ? 'warn' : 'ok')
  }

  const applyTemplate = (key: string) => {
    const tpl = templateByKey(key, tpls)
    if (!tpl) return
    set({ narrative: billCaps(tpl.narrative.replace(/\{(\w+)\}/g, '[$1]')), taskCode: tpl.taskCode, activityCode: tpl.activityCode, tplKey: tpl.key })
  }

  return (
    <Modal
      title={isDraft ? 'Add hours to drafted entry' : existing ? 'Edit time entry' : 'Log time'}
      footer={
        <>
          {existing && (
            <button
              className="btn danger"
              title={isDraft ? 'Not billable — remove the draft' : 'Delete'}
              onClick={() =>
                isDraft
                  ? (s.remove('time', id!), closeDialog(), toast('Draft removed'))
                  : confirmAction('Delete this time entry?', () => {
                      s.remove('time', id!)
                      closeDialog()
                    }, { danger: true, confirmLabel: 'Delete' })
              }
            >
              <Trash2 size={14} /> {isDraft ? 'Not billable' : ''}
            </button>
          )}
          {existing && !isDraft && (
            <button
              className="btn"
              title="Start a timer for today that continues this work. Today's time logs as its own entry, linked to this one."
              onClick={() => {
                continueEntry(existing.id)
                closeDialog()
                toast(`Timer started — linked to ${fmtShort(existing.date)}`)
              }}
            >
              <CalendarPlus size={14} /> Continue today
            </button>
          )}
          <div className="spacer" />
          <button className="btn" onClick={closeDialog}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            Save
          </button>
        </>
      }
    >
      {existing?.exportedOn && (
        <div className="banner" style={{ marginBottom: 12 }}>
          <AlertTriangle size={15} /> Already sent to Tabs3 in the {fmtShort(existing.exportedOn)} spreadsheet. Changes here won't reach Tabs3 — change it there too.
        </div>
      )}
      {existing?.linkId && partsOf(existing.linkId).length > 1 && (
        <div className="banner" style={{ marginBottom: 12, alignItems: 'flex-start' }}>
          <Link2 size={15} />
          <div className="grow">
            <b>Linked — same work over several days</b>
            <div className="small">
              {partsOf(existing.linkId)
                .map((p) => `${fmtShort(p.date)}: ${p.kind === 'timer' ? `timer ${fmtElapsed(p.hours * 3_600_000)}${p.running ? ' (running)' : ''}` : `${p.hours.toFixed(1)} hr`}${p.id === existing.id ? ' (this one)' : ''}`)
                .join(' · ')}
            </div>
          </div>
          <button className="btn sm ghost" onClick={() => (unlink('entry', existing.id), toast('Unlinked'))}>
            Unlink
          </button>
        </div>
      )}
      {isDraft && (
        <div className="banner blue" style={{ marginBottom: 12 }}>
          Drafted when you finished this. Check the wording, add the hours, and save.
        </div>
      )}
      <div className="form-grid">
        <Field label="Case">
          <select className="select" value={t.caseId || ''} onChange={(e) => set({ caseId: e.target.value || undefined })}>
            <option value="">— General —</option>
            {s.list('cases').map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="row">
          <Field label="Date" className="grow">
            <input className="input" type="date" value={t.date || ''} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label="Hours">
            <input
              className="input"
              style={{ width: 90 }}
              type="number"
              step="0.1"
              min="0.1"
              autoFocus={isDraft}
              placeholder="0.0"
              value={hoursText}
              onChange={(e) => setHoursText(e.target.value)}
              onBlur={() => hoursText && setHoursText(roundTenth(Number(hoursText) || 0).toFixed(1))}
            />
          </Field>
        </div>
        <Field label="Start from a template" className="span-2">
          <select className="select" value="" onChange={(e) => applyTemplate(e.target.value)}>
            <option value="">Pick one to fill in the narrative and codes…</option>
            {TEMPLATES.map((x) => (
              <option key={x.key} value={x.key}>
                {x.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={
            <span className="row" style={{ justifyContent: 'space-between' }}>
              <span>Narrative</span>
              {(t.narrative || '').trim() && (
                <button
                  type="button"
                  className="btn sm"
                  title="Copy this description to paste into Tabs3"
                  onClick={async () => toast((await copyForTabs3(t.narrative)) ? 'Copied — paste it into Tabs3' : "Couldn't copy", 'ok')}
                >
                  <Copy size={13} /> Copy text
                </button>
              )}
            </span>
          }
          className="span-2"
          help="Codes are suggested from what you type — change them if needed."
        >
          <textarea
            className="textarea"
            autoFocus={!existing}
            value={t.narrative || ''}
            onChange={(e) => {
              const narrative = capsValue(e.target)
              const sug = suggestCodes(narrative)
              set({ narrative, taskCode: t.taskCode && (existing || t.tplKey) ? t.taskCode : sug.taskCode || t.taskCode, activityCode: t.activityCode && (existing || t.tplKey) ? t.activityCode : sug.activityCode || t.activityCode })
            }}
          />
        </Field>
        <Field label="UTBMS task code">
          <select className="select" value={t.taskCode || ''} onChange={(e) => set({ taskCode: e.target.value || undefined })}>
            <option value="">—</option>
            {TASK_CODES.map((c) => (
              <option key={c.code} value={c.code} disabled={c.phase}>
                {c.phase ? `— ${c.code} ${c.label} —` : `${c.code} ${c.label}`}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Activity code">
          <select className="select" value={t.activityCode || ''} onChange={(e) => set({ activityCode: e.target.value || undefined })}>
            <option value="">—</option>
            {ACTIVITY_CODES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} {c.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="bill-flags" style={{ marginTop: 12 }}>
        {(t.narrative || '').trim() && !flags.length && (
          <div className="bill-ok">
            <CheckIcon size={14} /> No billing problems spotted.
          </div>
        )}
        {flags.map((f) => (
          <div key={f.id} className={`bill-flag k-${f.kind}`}>
            <AlertTriangle size={14} />
            <div>
              <b>{f.label}.</b> {f.text}
            </div>
            <button className="btn sm ghost" title="Keep it as is — stop warning about this on this entry" onClick={() => set({ okFlags: [...new Set([...(t.okFlags || []), f.id])] })}>
              It's fine
            </button>
          </div>
        ))}
      </div>
    </Modal>
  )
}
