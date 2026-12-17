// The firm bills in ALL CAPS, so billing narratives (time entries, timers, drafted entries) and task and key-date
// names are uppercased as you type and whenever they're saved. Settings → Billing can turn it off.

import { store } from './store'

export const capsOn = () => store.settings.billingCaps !== false

export const billCaps = <T extends string | undefined>(s: T): T => (s && capsOn() ? (s.toUpperCase() as T) : s)

/** For an input's onChange: uppercases what you type in place, leaving the cursor where it was. */
export function capsValue(el: HTMLInputElement | HTMLTextAreaElement): string {
  if (!capsOn()) return el.value
  const up = el.value.toUpperCase()
  if (up !== el.value && up.length === el.value.length) {
    const a = el.selectionStart
    const b = el.selectionEnd
    el.value = up
    if (a !== null && b !== null) el.setSelectionRange(a, b)
  }
  return up
}

/** Uppercases existing narratives that haven't gone to Tabs3 yet (first run, or when caps is turned back on). */
export function capsExistingEntries() {
  if (!capsOn()) return
  for (const e of store.list('time')) {
    if (!e.exportedOn && e.narrative && e.narrative !== e.narrative.toUpperCase()) store.save('time', { id: e.id, narrative: e.narrative })
  }
}

/** Uppercases existing task and key-date names (first run, or when caps is turned back on). */
export function capsExistingNames() {
  if (!capsOn()) return
  for (const t of store.list('tasks')) if (t.title && t.title !== t.title.toUpperCase()) store.save('tasks', { id: t.id, title: t.title })
  for (const e of store.list('events')) if (e.title && e.title !== e.title.toUpperCase()) store.save('events', { id: e.id, title: e.title })
}
