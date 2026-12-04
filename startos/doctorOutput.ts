function plainOutput(output: string): string {
  return output.replace(/\x1b\[[0-9;]*m/g, '')
}

/** Plugin ids doctor reported as failing during load. */
export function doctorPluginLoadFailures(output: string): string[] {
  const plain = plainOutput(output)
  if (!plain.includes('Doctor finished with plugin load errors')) return []
  return [
    ...new Set(
      [...plain.matchAll(/\[plugins\] (\S+) failed during load/g)].map(
        (m) => m[1],
      ),
    ),
  ]
}

/**
 * Plugin ids whose single diagnostic line says package convergence needs
 * `openclaw update repair`. Requiring both markers on the same line avoids
 * combining unrelated warnings.
 */
export function doctorPendingUpdateRepairPlugins(output: string): string[] {
  const plain = plainOutput(output)
  return [
    ...new Set(
      [
        ...plain.matchAll(
          /\[state-migrations\] Plugin "([^"\n]+)" data\/settings upgrade is unfinished:[^\n]*action="openclaw update repair" status=pending\b/g,
        ),
      ].map((match) => match[1]),
    ),
  ]
}

export function doctorNeedsUpdateRepair(output: string): boolean {
  return doctorPendingUpdateRepairPlugins(output).length > 0
}

/**
 * Return why structured update-repair output is incomplete, or null when the
 * core and plugin convergence both completed. Top-level warnings are allowed
 * only when the plugin phase itself is clean.
 */
export function updateRepairJsonFailure(output: string): string | null {
  let result: unknown
  try {
    result = JSON.parse(output.trim())
  } catch {
    return 'update repair did not return valid JSON'
  }
  if (!result || typeof result !== 'object')
    return 'update repair returned an invalid result'

  const record = result as Record<string, unknown>
  if (record.coreUpdate !== 'completed')
    return `update repair left coreUpdate ${String(record.coreUpdate ?? 'unset')}`
  if (record.status !== 'ok' && record.status !== 'warning')
    return `update repair returned status ${String(record.status ?? 'unset')}`

  const postUpdate = record.postUpdate
  if (!postUpdate || typeof postUpdate !== 'object')
    return 'update repair did not report post-update convergence'
  const plugins = (postUpdate as Record<string, unknown>).plugins
  if (!plugins || typeof plugins !== 'object')
    return 'update repair did not report plugin convergence'

  const pluginRecord = plugins as Record<string, unknown>
  if (pluginRecord.status !== 'ok')
    return `update repair returned plugin status ${String(pluginRecord.status ?? 'unset')}`
  if (!Array.isArray(pluginRecord.warnings))
    return 'update repair did not report plugin warnings'
  if (pluginRecord.warnings.length)
    return 'update repair left plugin warnings unresolved'

  const sync = pluginRecord.sync
  if (!sync || typeof sync !== 'object')
    return 'update repair did not report plugin synchronization'
  const syncRecord = sync as Record<string, unknown>
  if (!Array.isArray(syncRecord.warnings))
    return 'update repair did not report plugin synchronization warnings'
  if (syncRecord.warnings.length)
    return 'update repair left plugin synchronization warnings unresolved'
  if (!Array.isArray(syncRecord.errors))
    return 'update repair did not report plugin synchronization errors'
  if (syncRecord.errors.length)
    return 'update repair left plugin synchronization errors unresolved'

  if (!Array.isArray(pluginRecord.integrityDrifts))
    return 'update repair did not report plugin integrity drift'
  if (pluginRecord.integrityDrifts.length)
    return 'update repair left plugin integrity drift unresolved'
  return null
}
