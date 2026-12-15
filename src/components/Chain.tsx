import { Link2 } from 'lucide-react'
import { fmtShort } from '../lib/dates'
import { partsOf } from '../lib/links'
import { useStore } from '../lib/store'
import { fmtElapsed, useTimers } from '../lib/timer'

/** "Part 2 of 3 · also Fri Dec 11, Mon Dec 14", with every part and the total in the tooltip. */
export function ChainChip({ linkId, self }: { linkId?: string; self?: string }) {
  useStore()
  useTimers()
  const parts = partsOf(linkId)
  if (parts.length < 2) return null
  const idx = parts.findIndex((p) => p.id === self)
  const others = [...new Set(parts.filter((p) => p.id !== self).map((p) => fmtShort(p.date)))]
  const total = parts.reduce((n, p) => n + p.hours, 0)
  const lines = parts.map(
    (p, i) => `${i + 1}. ${fmtShort(p.date)} — ${p.kind === 'timer' ? `timer ${fmtElapsed(p.hours * 3_600_000)}${p.running ? ' (running)' : ''}` : `${p.hours.toFixed(1)} hr logged`}`,
  )
  return (
    <span className="chip purple chain" title={['Linked — same work over several days:', ...lines, `About ${total.toFixed(1)} hr in all`].join('\n')}>
      <Link2 size={11} />
      {idx >= 0 ? `Part ${idx + 1} of ${parts.length}` : `${parts.length} parts`} · also {others.join(', ')}
    </span>
  )
}
