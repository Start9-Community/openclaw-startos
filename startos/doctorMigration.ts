import { T } from '@start9labs/start-sdk'
import {
  SIGNAL_PLUGIN,
  upgradeSignalPluginForUpdate,
} from './actions/configureSignal'
import {
  SIMPLEX_PLUGIN,
  upgradeSimplexPluginForUpdate,
} from './actions/configureSimplex'
import { openclawJson } from './fileModels/openclaw.json'
import { i18n } from './i18n'
import { pinPluginForDowngrade, pluginPolicyId } from './plugins'
import { DOCTOR_TIMEOUT_MS, runOpenclawCliStopped } from './utils'

// A migration cannot submit a channel's action, so it upgrades the plugin itself.
const pluginUpgrades = {
  [SIMPLEX_PLUGIN.id]: upgradeSimplexPluginForUpdate,
  [SIGNAL_PLUGIN.id]: upgradeSignalPluginForUpdate,
}
const doctorArgs = ['doctor', '--fix', '--non-interactive']
const isManagedPlugin = (id: string) =>
  Object.hasOwn(pluginUpgrades, pluginPolicyId(id))
const readPluginPolicy = () => openclawJson.read((c) => c?.plugins).once()

type PluginPolicy = Awaited<ReturnType<typeof readPluginPolicy>>

function restoreManagedMembership(before?: string[], after?: string[]) {
  const authored = before?.filter(isManagedPlugin) ?? []
  const current = after?.filter(isManagedPlugin) ?? []
  if (
    authored.length === current.length &&
    authored.every((id, i) => id === current[i])
  )
    return after
  return [...(after ?? []).filter((id) => !isManagedPlugin(id)), ...authored]
}

async function restorePluginPolicy(effects: T.Effects, before: PluginPolicy) {
  await openclawJson.update(effects, (cfg) => {
    if (!cfg) return null
    const after = cfg.plugins
    let allow = after?.allow
    if (before?.allow?.length) {
      const restored = restoreManagedMembership(before.allow, allow)
      // An empty allowlist drops the restriction.
      allow = restored?.length ? restored : before.allow
    }
    const deny = restoreManagedMembership(before?.deny, after?.deny)
    const entries = { ...after?.entries }
    const keys = new Set([
      ...Object.keys(before?.entries ?? {}),
      ...Object.keys(entries),
    ])
    let changed = allow !== after?.allow || deny !== after?.deny
    for (const id of keys) {
      if (!isManagedPlugin(id)) continue
      const { enabled, ...config } = entries[id] ?? {}
      const authored = before?.entries?.[id]
      if (enabled === authored?.enabled) continue
      changed = true
      if (authored || Object.keys(config).length) {
        entries[id] = { ...config, enabled: authored?.enabled }
      } else {
        delete entries[id]
      }
    }
    return changed
      ? { ...cfg, plugins: { ...after, allow, deny, entries } }
      : null
  })
}

/**
 * Records each Doctor pass before restoring managed plugin policy. Both happen
 * even when the Doctor call throws: Doctor can have finished by then.
 */
async function runMigrationDoctor(
  effects: T.Effects,
  afterRun?: () => Promise<void>,
) {
  const policy = await readPluginPolicy()
  try {
    const r = await runOpenclawCliStopped(
      effects,
      'openclaw-doctor',
      doctorArgs,
      DOCTOR_TIMEOUT_MS,
    )
    return {
      code: r.exitCode ?? r.exitSignal,
      output: `${String(r.stderr)}\n${String(r.stdout)}`,
    }
  } finally {
    try {
      await afterRun?.()
    } finally {
      await restorePluginPolicy(effects, policy)
    }
  }
}

type DoctorResult = Awaited<ReturnType<typeof runMigrationDoctor>>

function reportedPluginLoadErrors({ code, output }: DoctorResult) {
  return (
    code === 1 &&
    output
      .replace(/\x1b\[[0-9;]*m/g, '')
      .includes('Doctor finished with plugin load errors.')
  )
}

function assertDoctorSucceeded(result: DoctorResult) {
  if (result.code === 0) return
  const command = `openclaw ${doctorArgs.join(' ')}, exit ${result.code}`
  const message = reportedPluginLoadErrors(result)
    ? `${i18n('OpenClaw migrated its state, but these plugins cannot load on this version')}. ${i18n('Update or disable them (for SimpleX, set Configure SimpleX to Disabled), then update again.')}`
    : i18n('OpenClaw could not migrate its state')
  throw new Error(`${message} (${command}):\n${result.output}`)
}

/** Runs the state repair required before importing legacy session stores. */
export async function migrateStateWithDoctor(effects: T.Effects) {
  assertDoctorSucceeded(await runMigrationDoctor(effects))
}

/**
 * The `up` of an OpenClaw update. Repairs state before reconciling channel
 * plugin pins; the last repair must pass. Doctor moves the Signal plugin,
 * which is released with OpenClaw and pinned to it, and the pin is installed
 * here when doctor did not. `afterEachDoctorRun` is for what must be recorded
 * as soon as doctor has changed it, whether or not the migration then succeeds.
 */
export async function migrateWithDoctor(
  effects: T.Effects,
  afterEachDoctorRun?: () => Promise<void>,
): Promise<void> {
  const first = await runMigrationDoctor(effects, afterEachDoctorRun)
  // Doctor reports plugin load errors after its state repairs. Any other
  // non-zero exit fails the update here, including one where doctor names its
  // own recovery; this is where such an outcome would be recognized. One has
  // been seen: through 2026.12.2, an installed plugin other than the two
  // managed ones (Codex, coming from 2026.9.4) made doctor exit 1 with
  // `action="openclaw update repair" status=pending`, and only that command
  // followed by doctor got past it (#38). 2026.12.4's doctor prints the same
  // line and then finishes by itself. Running a recovery from here is
  // unsettled: what it does to plugin policy and to the managed plugins'
  // versions, and a signal sturdier than a line of doctor's output.
  if (first.code !== 0 && !reportedPluginLoadErrors(first))
    return assertDoctorSucceeded(first)

  let attempted = false
  for (const upgrade of Object.values(pluginUpgrades)) {
    if (await upgrade(effects)) attempted = true
  }
  assertDoctorSucceeded(
    attempted ? await runMigrationDoctor(effects, afterEachDoctorRun) : first,
  )
}

/**
 * The `down` of an OpenClaw update, for a previous release that opens these
 * databases (UPDATING.md says when that holds). Puts back what an older
 * OpenClaw does not accept: the Signal plugin, whose newer build requires the
 * newer OpenClaw (best effort), and the config's stamp of the release that
 * last wrote it, on which an older gateway refuses to start. `simplexVersion`
 * is for an update that raised the SimpleX plugin to a release the previous
 * OpenClaw cannot load: that build is put back too, when the plugin is
 * installed. The stamp goes last, since installing a plugin writes the config.
 */
export async function prepareOpenClawDowngrade(
  effects: T.Effects,
  version: string,
  simplexVersion?: string,
): Promise<void> {
  await pinPluginForDowngrade(effects, SIGNAL_PLUGIN, version)
  if (simplexVersion)
    await pinPluginForDowngrade(effects, SIMPLEX_PLUGIN, simplexVersion)
  await openclawJson.merge(effects, { meta: { lastTouchedVersion: version } })
}
