import { FileSpreadsheet, Repeat, Search } from 'lucide-react'
import { useState } from 'react'
import { effectiveDue, sortByDue, sortDate, taskSort } from '../lib/actions'
import { addDays, todayISO } from '../lib/dates'
import { inSignOff } from '../lib/sendout'
import { downloadTaskList } from '../lib/exports'
import { useStore } from '../lib/store'
import type { Task, TaskKind, TaskSort } from '../lib/types'
import { navigate, openDialog } from '../lib/ui'
import { TaskRow } from '../components/TaskRow'
import { Empty, Seg } from '../components/ui'

type View = 'open' | 'done' | 'all'
type Preset = 'all' | 'overdue' | 'week' | 'summaries' | 'nodate'

export function Tasks({ preset: initialPreset = 'all', followups = false }: { preset?: string; followups?: boolean }) {
  const s = useStore()
  const [view, setView] = useState<View>('open')
  const [preset, setPreset] = useState<Preset>((initialPreset as Preset) || 'all')
  const [caseId, setCaseId] = useState('')
  const [kind, setKind] = useState<TaskKind | ''>(followups ? 'followup' : '')
  const [who, setWho] = useState('')
  const [q, setQ] = useState('')
  const today = todayISO()
  const mode = taskSort()
  const key = (t: Task) => sortDate(t, mode)
  const isOverdue = (t: Task) => (effectiveDue(t) || '9999') < today

  let list = s.list('tasks')
  if (view === 'open') list = list.filter((t) => t.status !== 'done')
  if (view === 'done') list = list.filter((t) => t.status === 'done')
  if (caseId) list = list.filter((t) => (caseId === '_none' ? !t.caseId : t.caseId === caseId))
  if (kind) list = list.filter((t) => t.kind === kind)
  if (who) list = list.filter((t) => t.assignedBy === who || t.waitingOn === who)
  if (q) {
    const ql = q.toLowerCase()
    list = list.filter((t) => [t.title, t.notes, t.waitingOn, t.assignedBy, s.find('cases', t.caseId)?.name].some((x) => x?.toLowerCase().includes(ql)))
  }
  if (preset === 'overdue') list = list.filter(isOverdue)
  if (preset === 'week') list = list.filter((t) => {
    const d = key(t)
    return !!d && d >= today && d <= addDays(today, 7)
  })
  if (preset === 'summaries') list = list.filter((t) => t.kind === 'summary')
  if (preset === 'nodate') list = list.filter((t) => !key(t))
  list = view === 'done' ? list.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)) : list.sort(sortByDue)

  const groups: { title: string; items: Task[] }[] = []
  if (view === 'done') groups.push({ title: 'Completed', items: list })
  else {
    // Finished QPOs waiting on the OK or ready to send get their own group (unless they're overdue).
    const signOff = list.filter((t) => inSignOff(t) && !isOverdue(t))
    const rest = list.filter((t) => !signOff.includes(t) && !isOverdue(t))
    groups.push({ title: 'Overdue', items: list.filter((t) => isOverdue(t)) })
    // Past your own turn-in date isn't overdue, but it should be near the top.
    groups.push({ title: 'Past your turn-in date', items: rest.filter((t) => (key(t) || '9999') < today) })
    groups.push({ title: 'Sign-off and sending', items: signOff })
    const g = (title: string, f: (d?: string) => boolean) => groups.push({ title, items: rest.filter((t) => f(key(t))) })
    g('Today', (d) => d === today)
    g('Next 7 days', (d) => !!d && d > today && d <= addDays(today, 7))
    g('Next 30 days', (d) => !!d && d > addDays(today, 7) && d <= addDays(today, 30))
    g('Later', (d) => !!d && d > addDays(today, 30))
    g('No date', (d) => !d)
  }
  const setSort = (v: TaskSort) => s.updateSettings({ taskSort: v })
  const people = [...new Set(s.list('tasks').flatMap((t) => [t.assignedBy, t.waitingOn]).filter(Boolean) as string[])].sort()

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>{followups ? 'Follow-ups' : 'Tasks'}</h1>
          <div className="sub">
            {followups
              ? `Letters, emails and calls you're waiting on. You get a nudge every ${s.settings.followUpBusinessDays} business days until the loop is closed.`
              : `${list.length} ${view === 'done' ? 'completed' : view === 'open' ? 'open' : ''} task${list.length === 1 ? '' : 's'}`}
          </div>
        </div>
        <button className="btn" onClick={() => downloadTaskList()} title="Every task in a spreadsheet (Open and Completed tabs) to send with your weekly email">
          <FileSpreadsheet size={14} /> <span className="hide-mobile">Export to Excel</span>
        </button>
        {followups && (
          <button className="btn primary" onClick={() => openDialog({ type: 'workflow', workflowId: 'letter_sent' })}>
            <Repeat size={14} /> New follow-up
          </button>
        )}
      </div>

      <div className="row wrap" style={{ marginBottom: 14 }}>
        <Seg
          value={view}
          onChange={setView}
          options={[
            { value: 'open', label: 'Open' },
            { value: 'done', label: 'Completed' },
            { value: 'all', label: 'All' },
          ]}
        />
        {!followups && (
          <select className="select" style={{ width: 'auto' }} value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
            <option value="all">Any date</option>
            <option value="overdue">Overdue</option>
            <option value="week">Next 7 days</option>
            <option value="summaries">Summary reports</option>
            <option value="nodate">No date</option>
          </select>
        )}
        <select className="select" style={{ width: 'auto' }} value={caseId} onChange={(e) => setCaseId(e.target.value)}>
          <option value="">All cases</option>
          <option value="_none">No case</option>
          {s.list('cases').map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {!followups && (
          <select className="select" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as TaskKind | '')}>
            <option value="">All types</option>
            <option value="task">Tasks</option>
            <option value="deadline">Deadlines</option>
            <option value="followup">Follow-ups</option>
            <option value="summary">Summaries</option>
          </select>
        )}
        {people.length > 0 && (
          <select className="select" style={{ width: 'auto' }} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Anyone</option>
            {people.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        )}
        {view !== 'done' && !followups && (
          <span className="row" style={{ gap: 6 }} title="Turn-in date: tasks line up by when you want to turn them in (or the deadline, if that's sooner). Deadline: by the deadline you were given or the court date. Tasks with only a turn-in date sort by it either way.">
            <span className="small muted">Sort by</span>
            <Seg<TaskSort>
              value={mode}
              onChange={setSort}
              options={[
                { value: 'turnin', label: 'Turn-in date' },
                { value: 'deadline', label: 'Deadline' },
              ]}
            />
          </span>
        )}
        <div className="quickadd" style={{ maxWidth: 260, height: 34, background: 'var(--card)' }}>
          <Search size={14} color="var(--muted)" />
          <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="stack">
        {!list.length && (
          <div className="card">
            <Empty>
              {followups ? (
                <>
                  Nothing you're waiting on. When you send a letter or email that needs an answer, log it under{' '}
                  <a href="#/followups" onClick={(e) => (e.preventDefault(), openDialog({ type: 'workflow', workflowId: 'letter_sent' }))}>
                    New follow-up
                  </a>
                  .
                </>
              ) : (
                'Nothing matches.'
              )}
            </Empty>
          </div>
        )}
        {groups
          .filter((g) => g.items.length)
          .map((g) => (
            <div key={g.title} className="card">
              <div className="card-head">
                <h2 style={{ color: g.title === 'Overdue' ? 'var(--red)' : g.title === 'Past your turn-in date' ? 'var(--amber)' : undefined }}>{g.title}</h2>
                <span className="count">{g.items.length}</span>
              </div>
              <div className="list">
                {g.items.map((t) => (
                  <TaskRow key={t.id} t={t} />
                ))}
              </div>
            </div>
          ))}
      </div>
      {initialPreset !== 'all' && preset !== 'all' && (
        <p className="small" style={{ marginTop: 12 }}>
          <a href="#/tasks" onClick={() => navigate('tasks')}>
            Show all tasks
          </a>
        </p>
      )}
    </div>
  )
}
