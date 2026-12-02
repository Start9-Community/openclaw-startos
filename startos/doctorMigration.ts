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
 * Run `doctor --fix` for a package update, as upstream's updater does before
 * serving; this image's entrypoint is the bare gateway. When doctor reports one
 * of our channel plugins failing to load, upgrade it to its pin and run doctor
 * again. Throws when the state still does not check out.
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
  // Doctor exits 1 for a plugin that cannot load, after its repairs ran.
  // Upgrade ours to their pins, then check again; installs come after
  // doctor so they never run against unmigrated state.
  if (result.code !== 0) {
    let upgraded = false
    for (const id of doctorPluginLoadFailures(result.output)) {
      if (await pluginUpgrades[id]?.(effects)) upgraded = true
    }
    if (upgraded) result = await runDoctor()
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
