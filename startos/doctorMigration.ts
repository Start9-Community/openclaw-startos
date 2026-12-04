import { T } from '@start9labs/start-sdk'
import {
  SIGNAL_PLUGIN,
  upgradeSignalPluginForUpdate,
} from './actions/configureSignal'
import {
  SIMPLEX_PLUGIN,
  upgradeSimplexPluginForUpdate,
} from './actions/configureSimplex'
import { i18n } from './i18n'
import {
  DOCTOR_TIMEOUT_MS,
  doctorPluginLoadFailures,
  runOpenclawCliStopped,
} from './utils'

// A migration cannot submit a channel's action, so it upgrades the plugin itself.
const pluginUpgrades: Record<string, (effects: T.Effects) => Promise<boolean>> =
  {
    [SIMPLEX_PLUGIN.id]: upgradeSimplexPluginForUpdate,
    [SIGNAL_PLUGIN.id]: upgradeSignalPluginForUpdate,
  }

/**
 * Upgrade the given channel plugins to their pins. Returns true when an
 * install was attempted. With `tolerateErrors` an install error is logged and
 * still counts, since OpenClaw can report one after publishing the plugin.
 */
async function upgradePlugins(
  effects: T.Effects,
  ids: string[],
  tolerateErrors: boolean,
): Promise<boolean> {
  let attempted = false
  for (const id of ids) {
    const upgrade = pluginUpgrades[id]
    if (!upgrade) continue
    try {
      if (await upgrade(effects)) attempted = true
    } catch (err) {
      if (!tolerateErrors) throw err
      console.warn(
        `Could not upgrade the ${id} plugin: ${(err as Error).message}`,
      )
      attempted = true
    }
  }
  return attempted
}

/**
 * Run `doctor --fix` for a package update, as upstream's updater does before
 * serving; this image's entrypoint is the bare gateway. Brings the channel
 * plugins configured through StartOS to their pins, without touching
 * OpenClaw's plugin policy, and runs doctor again after any install. Throws
 * when the final doctor run fails.
 *
 * `afterEachRun` runs after every doctor pass, even one that goes on to fail.
 */
export async function migrateWithDoctor(
  effects: T.Effects,
  afterEachRun: () => Promise<void> = async () => {},
): Promise<void> {
  const args = ['doctor', '--fix', '--non-interactive']
  const runDoctor = async () => {
    const r = await runOpenclawCliStopped(
      effects,
      'openclaw-doctor',
      args,
      DOCTOR_TIMEOUT_MS,
    )
    await afterEachRun()
    return {
      code: r.exitCode ?? r.exitSignal,
      output: `${String(r.stderr)}\n${String(r.stdout)}`,
    }
  }

  let result = await runDoctor()
  if (result.code !== 0) {
    // Doctor exits 1 for a plugin that cannot load, after its repairs ran.
    // Installs come after doctor so they never run against unmigrated state.
    const failed = doctorPluginLoadFailures(result.output)
    if (await upgradePlugins(effects, failed, false)) result = await runDoctor()
  } else if (
    // Since 2026.12 doctor passes with a plugin the gateway then refuses to
    // load (SimpleX 2.0.0), and updates official plugins (Signal) only on a
    // best-effort basis. A plugin left behind its pin still gets the
    // startup check's task if this install fails.
    await upgradePlugins(effects, Object.keys(pluginUpgrades), true)
  ) {
    result = await runDoctor()
  }
  if (result.code === 0) return

  const failedPlugins = doctorPluginLoadFailures(result.output)
  if (failedPlugins.length) {
    throw new Error(
      `${i18n('OpenClaw migrated its state, but these plugins cannot load on this version')}: ${failedPlugins.join(', ')}. ${i18n('Update or disable them (for SimpleX, set Configure SimpleX to Disabled), then update again.')}\n${result.output}`,
    )
  }
  throw new Error(
    `${i18n('OpenClaw could not migrate its state')} (openclaw ${args.join(' ')}, exit ${result.code}):\n${result.output}`,
  )
}
