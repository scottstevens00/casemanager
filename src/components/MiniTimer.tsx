// A small always-on-top timer bar (Chrome's Document Picture-in-Picture): pause, resume, stop & log, switch
// and start timers without bringing Case Manager forward. Stays on top of Word, Outlook, anything, while the
// Case Manager tab is open.

import { Pause, Play, Plus, Square } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { capsValue } from '../lib/caps'
import { useStore } from '../lib/store'
import { elapsedMs, fmtElapsed, fmtStarted, pauseTimer, resumeTimer, startedBeforeToday, startTimer, stopTimer, useTimers, type Timer } from '../lib/timer'
import { toast } from '../lib/ui'

interface DocumentPiP {
  requestWindow(opts?: { width?: number; height?: number }): Promise<Window>
  window: Window | null
}
const dpip = () => (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture

/** Chrome on a computer only (not the phone app). */
export const miniSupported = () => typeof window !== 'undefined' && !!dpip()

let pipWin: Window | null = null
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const subscribe = (f: () => void) => (subs.add(f), () => subs.delete(f))

/** Opens the mini timer bar (or brings it forward). Has to come from a click. */
export async function openMiniTimer() {
  if (pipWin && !pipWin.closed) return pipWin.focus()
  const api = dpip()
  if (!api) return toast('The mini timer needs Chrome on a computer', 'warn')
  let w: Window
  try {
    w = await api.requestWindow({ width: 360, height: 250 })
  } catch {
    return toast("Couldn't open the mini timer", 'warn')
  }
  // Bring the app's styles and theme along.
  for (const sheet of [...document.styleSheets]) {
    try {
      const style = w.document.createElement('style')
      style.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n')
      w.document.head.appendChild(style)
    } catch {
      if (sheet.href) {
        const link = w.document.createElement('link')
        link.rel = 'stylesheet'
        link.href = sheet.href
        w.document.head.appendChild(link)
      }
    }
  }
  w.document.documentElement.dataset.theme = document.documentElement.dataset.theme
  w.document.title = 'Timers — Case Manager'
  w.document.body.className = 'mini-body'
  w.addEventListener('pagehide', () => {
    pipWin = null
    emit()
  })
  pipWin = w
  emit()
}

/** Renders the mini timer into its window while it's open. Lives at the app root. */
export function MiniTimerHost() {
  const w = useSyncExternalStore(subscribe, () => pipWin)
  if (!w) return null
  return createPortal(<MiniTimer win={w} />, w.document.body)
}

function MiniTimer({ win }: { win: Window }) {
  const s = useStore()
  const timers = useTimers()
  // Tick from the mini window itself, so it keeps counting while the Case Manager tab is in the background.
  const [, setNow] = useState(0)
  useEffect(() => {
    const id = win.setInterval(() => setNow(Date.now()), 1000)
    return () => win.clearInterval(id)
  }, [win])
  useEffect(() => {
    win.document.documentElement.dataset.theme = document.documentElement.dataset.theme
  })
  const [adding, setAdding] = useState(false)
  const [caseId, setCaseId] = useState('')
  const [narr, setNarr] = useState('')
  const cases = s.list('cases').filter((c) => c.status !== 'closed').sort((a, b) => a.name.localeCompare(b.name))
  const name = (t: Timer) => s.find('cases', t.caseId)?.name || 'General'

  const main = timers.find((t) => !t.paused) || [...timers].sort((a, b) => b.start - a.start)[0]
  const others = timers.filter((t) => t !== main)

  const logIt = (id: string) => {
    stopTimer(id)
    window.focus()
  }
  const start = () => {
    startTimer({ caseId: caseId || undefined, narrative: narr.trim() || undefined })
    setAdding(false)
    setNarr('')
  }

  return (
    <div className="mini">
      {main ? (
        <div className="mini-main">
          <div className="mini-info">
            <div className="mini-case ellipsis">
              {name(main)}
              {main.narrative ? <span className="muted"> · {main.narrative}</span> : null}
            </div>
            <div className="tiny" style={{ color: startedBeforeToday(main) ? 'var(--amber)' : 'var(--muted)' }}>
              {main.paused ? 'Paused · ' : ''}
              {fmtStarted(main)}
            </div>
          </div>
          <div className="mini-controls">
            <span className={`mini-clock ${main.paused ? 'paused' : ''}`}>{fmtElapsed(elapsedMs(main))}</span>
            {main.paused ? (
              <button className="btn sm primary" title="Resume" onClick={() => resumeTimer(main.id)}>
                <Play size={14} /> Resume
              </button>
            ) : (
              <button className="btn sm" title="Pause" onClick={() => pauseTimer(main.id)}>
                <Pause size={14} /> Pause
              </button>
            )}
            <button className="btn sm" title="Stop and log the time (finish in Case Manager)" onClick={() => logIt(main.id)}>
              <Square size={13} /> Log
            </button>
          </div>
        </div>
      ) : (
        <div className="mini-empty muted small">No timers running.</div>
      )}

      {others.length > 0 && (
        <div className="mini-list">
          {others.map((t) => (
            <div key={t.id} className="mini-row">
              <span className="ellipsis grow small">
                {name(t)}
                {t.narrative ? <span className="muted"> · {t.narrative}</span> : null}
              </span>
              <span className="mono small muted">{fmtElapsed(elapsedMs(t))}</span>
              <button className="icon-btn" title={`Resume (pauses the one running) · ${fmtStarted(t)}`} onClick={() => resumeTimer(t.id)}>
                <Play size={14} />
              </button>
              <button className="icon-btn" title="Stop and log" onClick={() => logIt(t.id)}>
                <Square size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {adding ? (
        <div className="mini-add">
          <select className="select sm" value={caseId} onChange={(e) => setCaseId(e.target.value)}>
            <option value="">General</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            className="input sm grow"
            autoFocus
            placeholder="What you're working on"
            value={narr}
            onChange={(e) => setNarr(capsValue(e.target))}
            onKeyDown={(e) => e.key === 'Enter' && start()}
          />
          <button className="btn sm primary" onClick={start}>
            <Play size={13} /> Start
          </button>
        </div>
      ) : (
        <button className="btn sm ghost mini-new" onClick={() => setAdding(true)}>
          <Plus size={13} /> New timer
        </button>
      )}
    </div>
  )
}
