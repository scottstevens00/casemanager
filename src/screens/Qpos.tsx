import { Send } from 'lucide-react'
import { sortByDue } from '../lib/actions'
import { approverFor, firstName, isQpo, sendStage } from '../lib/sendout'
import { useStore } from '../lib/store'
import type { Task } from '../lib/types'
import { TaskRow } from '../components/TaskRow'

/** QPOs that still have to go out, by step. They stay on the task list too; this is the "don't forget to send" view. */
export function Qpos() {
  const s = useStore()
  const tasks = s.list('tasks')
  const qpos = tasks.filter((t) => isQpo(t) && t.status !== 'done')
  const ready = qpos.filter((t) => sendStage(t) === 'ready').sort(sortByDue)
  const awaiting = qpos.filter((t) => sendStage(t) === 'awaiting_ok').sort(sortByDue)
  const drafting = qpos.filter((t) => sendStage(t) === 'drafting').sort(sortByDue)
  const signedBack = tasks
    .filter((t) => t.status !== 'done' && (t.wfKey === 'qpo_followup' || (t.kind === 'followup' && /signed.*qpo/i.test(t.title))))
    .sort(sortByDue)
  const approvers = [...new Set(awaiting.map((t) => firstName(approverFor(t, t.caseId ? s.find('cases', t.caseId) : undefined))).filter(Boolean))]

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>QPOs</h1>
          <div className="sub">
            {qpos.length
              ? `${qpos.length} stipulated QPO${qpos.length === 1 ? '' : 's'} still to go out. They stay on your task list too.`
              : 'Nothing waiting to go out.'}
          </div>
        </div>
      </div>
      <div className="stack">
        <Group title="Ready to send — mail these out" tone="red" items={ready} empty="Nothing approved and waiting to be sent." />
        <Group title={`Waiting on ${approvers.length === 1 ? `${approvers[0]}'s` : 'the'} OK`} items={awaiting} empty="Nothing waiting on approval." />
        <Group title="Still being drafted" items={drafting} empty="No QPOs in progress." />
        {signedBack.length > 0 && <Group title="Sent — waiting on the signed copy" items={signedBack} />}
      </div>
    </div>
  )
}

function Group(props: { title: string; items: Task[]; empty?: string; tone?: 'red' }) {
  const hot = props.tone === 'red' && props.items.length > 0
  return (
    <div className="card">
      <div className="card-head">
        {hot && <Send size={16} color="var(--red)" />}
        <h2 className="grow" style={{ color: hot ? 'var(--red)' : undefined }}>
          {props.title}
        </h2>
        <span className="small muted">{props.items.length}</span>
      </div>
      {props.items.length ? props.items.map((t) => <TaskRow key={t.id} t={t} />) : <div className="empty small muted">{props.empty}</div>}
    </div>
  )
}
