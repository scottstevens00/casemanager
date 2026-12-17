import { Plus, Receipt, RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import { DEFAULT_RESTRICTED_WORDS, starterLimits } from '../lib/billing'
import { uid, useStore } from '../lib/store'
import { templateByKey, TEMPLATES } from '../lib/templates'
import { capsExistingEntries, capsExistingNames } from '../lib/caps'
import type { HourLimit, NarrativeTemplate } from '../lib/types'
import { toast } from '../lib/ui'
import { ACTIVITY_CODES, TASK_CODES } from '../lib/utbms'
import { Check, Field } from '../components/ui'

export function BillingSettings() {
  const s = useStore()
  const st = s.settings
  const words = st.restrictedWords ?? DEFAULT_RESTRICTED_WORDS
  const limits = st.hourLimits || []
  const [word, setWord] = useState('')
  const carriers = [...new Set(s.list('cases').map((c) => c.carrier?.trim()).filter(Boolean) as string[])].sort()

  const setLimit = (id: string, p: Partial<HourLimit>) => s.updateSettings({ hourLimits: limits.map((l) => (l.id === id ? { ...l, ...p } : l)) })
  const setTpl = (key: string, p: Partial<NarrativeTemplate>) => {
    const cur = templateByKey(key, st.templates)!
    s.updateSettings({ templates: { ...(st.templates || {}), [key]: { narrative: cur.narrative, taskCode: cur.taskCode, activityCode: cur.activityCode, ...p } } })
  }

  return (
    <div className="card card-body">
      <div className="row" style={{ marginBottom: 12 }}>
        <Receipt size={16} />
        <h2>Billing</h2>
      </div>
      <div className="form-grid">
        <Field label="Tabs3 timekeeper number" help="Goes on every row of the Tabs3 spreadsheet.">
          <input className="input" value={st.timekeeperId || ''} onChange={(e) => s.updateSettings({ timekeeperId: e.target.value })} />
        </Field>
        <Field label="Tabs3 transaction code" help="Optional. Ask billing if the firm uses one for attorney fees.">
          <input className="input" value={st.tabs3TransactionCode || ''} onChange={(e) => s.updateSettings({ tabs3TransactionCode: e.target.value })} />
        </Field>
        <Field label="End-of-day nudge" help="Business days. Clear it to turn the nudge off.">
          <input className="input" type="time" value={st.endOfDayTime || ''} onChange={(e) => s.updateSettings({ endOfDayTime: e.target.value })} />
        </Field>
        <div className="field" style={{ justifyContent: 'flex-end' }}>
          <Check checked={st.autoDraftTime !== false} onChange={(v) => s.updateSettings({ autoDraftTime: v })} label="Draft a time entry when I finish a task, send the QPO or send a follow-up" />
          <Check
            checked={st.billingCaps !== false}
            onChange={(v) => {
              s.updateSettings({ billingCaps: v })
              if (v) {
                capsExistingEntries()
                capsExistingNames()
              }
            }}
            label="ALL CAPS as you type: task and key-date names, time entries, timers and drafted entries"
          />
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <div className="label">Words carriers reject</div>
        <div className="small muted" style={{ marginBottom: 6 }}>
          Entries using these get flagged. Add what your carriers' guidelines ban.
        </div>
        <div className="row wrap">
          {words.map((w) => (
            <span key={w} className="chip">
              {w}
              <button className="icon-btn" style={{ padding: 0 }} onClick={() => s.updateSettings({ restrictedWords: words.filter((x) => x !== w) })}>
                <X size={11} />
              </button>
            </span>
          ))}
          <input
            className="input sm"
            style={{ width: 160 }}
            placeholder="Add a word or phrase"
            value={word}
            onChange={(e) => setWord(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && word.trim()) {
                s.updateSettings({ restrictedWords: [...new Set([...words, word.trim().toLowerCase()])] })
                setWord('')
              }
            }}
          />
          {st.restrictedWords && (
            <button className="btn sm ghost" onClick={() => s.updateSettings({ restrictedWords: undefined })}>
              <RotateCcw size={12} /> Reset
            </button>
          )}
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <div className="label">Carrier hour limits</div>
        <div className="small muted" style={{ marginBottom: 8 }}>
          From each carrier's billing guidelines. Entries over a limit get flagged. Leave the carrier blank to apply it to every case. "Per task" adds up all the time tied to the same task.
        </div>
        {limits.length > 0 && (
          <div className="limit-row limit-head hide-mobile">
            <span>Carrier</span>
            <span>What it covers</span>
            <span>Task code</span>
            <span>Activity</span>
            <span>Or words</span>
            <span>Max hrs</span>
            <span>Counted</span>
            <span />
          </div>
        )}
        <datalist id="carrier-list">
          {carriers.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {limits.map((l) => (
          <div key={l.id} className="limit-row">
            <input className="input sm" list="carrier-list" placeholder="All carriers" value={l.carrier} onChange={(e) => setLimit(l.id, { carrier: e.target.value })} />
            <input className="input sm" placeholder="e.g. Answer" value={l.label} onChange={(e) => setLimit(l.id, { label: e.target.value })} />
            <select className="select sm" value={l.taskCode || ''} onChange={(e) => setLimit(l.id, { taskCode: e.target.value || undefined })}>
              <option value="">Any</option>
              {TASK_CODES.filter((c) => !c.phase).map((c) => (
                <option key={c.code} value={c.code} title={c.label}>
                  {c.code}
                </option>
              ))}
            </select>
            <select className="select sm" value={l.activityCode || ''} onChange={(e) => setLimit(l.id, { activityCode: e.target.value || undefined })}>
              <option value="">Any</option>
              {ACTIVITY_CODES.map((c) => (
                <option key={c.code} value={c.code} title={c.label}>
                  {c.code}
                </option>
              ))}
            </select>
            <input
              className="input sm"
              placeholder="e.g. answer, pleading"
              defaultValue={(l.words || []).join(', ')}
              onBlur={(e) => setLimit(l.id, { words: e.target.value.split(',').map((w) => w.trim()).filter(Boolean) })}
            />
            <input className="input sm" type="number" step="0.1" min="0.1" value={l.maxHours} onChange={(e) => setLimit(l.id, { maxHours: Math.max(0.1, Number(e.target.value) || 0.1) })} />
            <select className="select sm" value={l.per} onChange={(e) => setLimit(l.id, { per: e.target.value as HourLimit['per'] })}>
              <option value="entry">Per entry</option>
              <option value="task">Per task</option>
            </select>
            <button className="icon-btn" title="Remove" onClick={() => s.updateSettings({ hourLimits: limits.filter((x) => x.id !== l.id) })}>
              <X size={14} />
            </button>
          </div>
        ))}
        <div className="row wrap" style={{ marginTop: 6 }}>
          <button className="btn sm" onClick={() => s.updateSettings({ hourLimits: [...limits, { id: uid(), carrier: '', label: '', maxHours: 1, per: 'entry' }] })}>
            <Plus size={13} /> Add a limit
          </button>
          {!limits.length && (
            <button
              className="btn sm ghost"
              onClick={() => {
                s.updateSettings({ hourLimits: starterLimits(uid) })
                toast('Starter limits added — change them to match your carriers')
              }}
            >
              Add starter limits (common guideline numbers)
            </button>
          )}
        </div>
      </div>

      <details style={{ marginTop: 18 }}>
        <summary className="label" style={{ cursor: 'pointer' }}>
          Narrative templates ({TEMPLATES.length})
        </summary>
        <div className="small muted" style={{ margin: '6px 0' }}>
          Used for drafted entries and the template picker in Log time. {'{name}'}, {'{who}'} and {'{what}'} fill in from the task; anything in [brackets] gets flagged until you fill it in.
        </div>
        {TEMPLATES.map((base) => {
          const t = templateByKey(base.key, st.templates)!
          const changed = !!st.templates?.[base.key]
          return (
            <div key={base.key} className="tpl-row">
              <div className="small" style={{ fontWeight: 600, paddingTop: 8 }}>
                {base.label}
                {changed && (
                  <button
                    className="btn sm ghost"
                    title="Back to the built-in wording"
                    onClick={() => {
                      const rest = { ...(st.templates || {}) }
                      delete rest[base.key]
                      s.updateSettings({ templates: rest })
                    }}
                  >
                    <RotateCcw size={11} />
                  </button>
                )}
              </div>
              <textarea className="textarea" rows={2} defaultValue={t.narrative} key={t.narrative} onBlur={(e) => e.target.value.trim() !== t.narrative && setTpl(base.key, { narrative: e.target.value.trim() })} />
              <select className="select sm" value={t.taskCode || ''} onChange={(e) => setTpl(base.key, { taskCode: e.target.value || undefined })}>
                <option value="">No task code</option>
                {TASK_CODES.filter((c) => !c.phase).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} {c.label}
                  </option>
                ))}
              </select>
              <select className="select sm" value={t.activityCode || ''} onChange={(e) => setTpl(base.key, { activityCode: e.target.value || undefined })}>
                <option value="">No activity</option>
                {ACTIVITY_CODES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} {c.label}
                  </option>
                ))}
              </select>
            </div>
          )
        })}
      </details>
    </div>
  )
}
