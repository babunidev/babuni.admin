import { useEffect, useState } from 'react'
import { onActionLogFailure } from './actionLogNotice'

export function ActionLogBanner() {
  const [failedAt, setFailedAt] = useState<string | null>(null)
  useEffect(() => onActionLogFailure(() => setFailedAt(new Date().toLocaleTimeString())), [])
  if (!failedAt) return null
  return (
    <div role="alert" className="flex shrink-0 flex-wrap items-center justify-center gap-3 border-b border-gold/30 bg-slate px-4 py-2 text-sm text-parchment">
      <span>
        The action at {failedAt} is missing from the action log: the log file could not be written.
        The result shown for the action itself is still correct. Check free space and permissions in ~/.local/state/babuni-admin.
      </span>
      <button type="button" onClick={() => setFailedAt(null)}
        className="rounded border border-gold/25 px-2 py-0.5 text-xs text-fog hover:text-parchment">
        Dismiss
      </button>
    </div>
  )
}
