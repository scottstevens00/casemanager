// Taskbar extras for the installed Chrome app: right-click the Case Manager icon for "Pause / resume timer"
// and "Stop & log timer" (manifest shortcuts), and the window title shows the running timer on hover.

import { allTimers, pauseTimer, resumeTimer, stopTimer } from './timer'
import { toast } from './ui'

/** Runs a timer shortcut: "toggle" pauses the running timer or resumes the last one; "log" stops and logs it. */
export function runTimerAction(action: string) {
  const ts = allTimers()
  const running = ts.find((t) => !t.paused)
  const last = running || [...ts].sort((a, b) => b.start - a.start)[0]
  if (!last) return toast('No timers yet — start one on the Time page')
  if (action === 'toggle') {
    if (running) {
      pauseTimer(running.id)
      toast('Timer paused')
    } else {
      resumeTimer(last.id)
      toast('Timer resumed')
    }
  } else if (action === 'log') stopTimer(last.id)
}

function fromUrl(url: string) {
  const a = new URL(url).searchParams.get('timer')
  if (a) runTimerAction(a)
}

/** Handles a shortcut launch, whether it opened a new window or reused the one already open. */
export function initLaunchActions() {
  const here = location.href
  let handledHere = false
  if (new URL(here).searchParams.has('timer')) {
    fromUrl(here)
    handledHere = true
    // Don't run it again on reload.
    history.replaceState(null, '', location.pathname + location.hash)
  }
  const lq = (window as unknown as { launchQueue?: { setConsumer(f: (p: { targetURL?: string }) => void): void } }).launchQueue
  lq?.setConsumer((p) => {
    if (!p.targetURL) return
    // A fresh launch reports the URL it opened with, which was handled above.
    if (handledHere && p.targetURL === here) {
      handledHere = false
      return
    }
    fromUrl(p.targetURL)
  })
}

/** "▶ 0:42 · HOWELL" — what the window title shows while a timer runs. */
export function timerTitle(ms: number, caseName: string) {
  const m = Math.floor(ms / 60_000)
  return `▶ ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} · ${caseName}`
}
