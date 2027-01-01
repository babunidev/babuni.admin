const listeners = new Set<() => void>()

/** Any service answer may say that its action could not be written to the
 * private action log. The action's own result is shown as usual; this raises
 * the separate warning. */
export function noteActionLog(value: unknown) {
  if (value && typeof value === 'object' && (value as { actionLog?: unknown }).actionLog === 'failed') {
    for (const listener of listeners) listener()
  }
}

export function onActionLogFailure(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
