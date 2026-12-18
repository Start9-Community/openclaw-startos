import { T, SubContainer } from '@start9labs/start-sdk'
import { manifest } from './manifest'
import { i18n } from './i18n'
import { openclawJson } from './fileModels/openclaw.json'
import { OPENCLAW_CLI_ENV, runOpenclawCliStopped } from './utils'

const PLUGIN_LIST_ARGS: [string, ...string[]] = ['plugins', 'list', '--json']

export function pluginPolicyId(id: string): string {
  return id.trim().toLowerCase()
}

export type ChannelPlugin = {
  id: string
  /** npm package name; installed as `npm:<name>@<minVersion>`. */
  name: string
  /** Minimum version the package treats as up to date. */
  minVersion: string
  /** Translated lead-in for an install failure. */
  installError: () => string
}

/** installed >= required by numeric release components; false when unknown. */
export function meetsMinVersion(
  installed: string | undefined,
  required: string,
): boolean {
  if (!installed) return false
  const parts = (v: string) =>
    v
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0)
  const a = parts(installed)
  const b = parts(required)
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x !== y) return x > y
  }
  return true
}

/** The listed version: `null` when the plugin is absent, `undefined` when the probe failed. */
function listedVersion(
  list: Awaited<ReturnType<typeof runOpenclawCliStopped>>,
  id: string,
): string | null | undefined {
  if (list.exitCode !== 0) return undefined
  try {
    const parsed = JSON.parse(String(list.stdout ?? ''))
    const plugins = Array.isArray(parsed) ? parsed : parsed?.plugins
    if (!Array.isArray(plugins)) return undefined
    const version = plugins.find((p) => p?.id === id)?.version
    if (version === undefined) return null
    return typeof version === 'string' ? version : undefined
  } catch {
    return undefined
  }
}

function pluginListMeetsMinVersion(
  list: Awaited<ReturnType<typeof runOpenclawCliStopped>>,
  plugin: ChannelPlugin,
): boolean | undefined {
  const version = listedVersion(list, plugin.id)
  return version === undefined
    ? undefined
    : meetsMinVersion(version ?? undefined, plugin.minVersion)
}

/**
 * Whether the plugin is current, probed in the running container.
 * `undefined` means the probe failed, which says nothing about the plugin.
 */
export async function pluginIsCurrent(
  subcontainer: SubContainer<typeof manifest>,
  plugin: ChannelPlugin,
): Promise<boolean | undefined> {
  const list = await subcontainer.exec(['openclaw', ...PLUGIN_LIST_ARGS], {
    user: 'node',
    env: OPENCLAW_CLI_ENV,
  })
  return pluginListMeetsMinVersion(list, plugin)
}

async function stoppedPluginIsCurrent(
  effects: T.Effects,
  plugin: ChannelPlugin,
): Promise<boolean | undefined> {
  const list = await runOpenclawCliStopped(
    effects,
    `${plugin.id}-list`,
    PLUGIN_LIST_ARGS,
  )
  return pluginListMeetsMinVersion(list, plugin)
}

/** Install the pinned build, throwing the output tail on failure. */
async function installPlugin(
  effects: T.Effects,
  plugin: ChannelPlugin,
  flag: '--accept-capabilities' | '--no-enable',
): Promise<void> {
  // Without OPENCLAW_DEBUG the CLI reports an unexpected failure with no reason.
  const install = await runOpenclawCliStopped(
    effects,
    `${plugin.id}-install`,
    [
      'plugins',
      'install',
      // `npm:` because a bare spec resolves on ClawHub only, and fails there.
      `npm:${plugin.name}@${plugin.minVersion}`,
      '--force',
      flag,
    ],
    undefined,
    { OPENCLAW_DEBUG: '1' },
  )
  if (install.exitCode !== 0) {
    const out = (
      String(install.stderr || '') + String(install.stdout || '')
    ).trim()
    console.error(out)
    const reason = out
      .split('\n')
      .find((line) => line.includes('[openclaw] Reason:'))
    throw new Error(
      `${plugin.installError()}: ${reason ?? (out ? out.slice(-400) : i18n('Unknown error'))}`,
    )
  }
}

/** Enables the explicitly configured plugin without changing other plugins' policy. */
async function repairPluginPolicy(
  effects: T.Effects,
  id: string,
): Promise<void> {
  const plugins = await openclawJson.read((c) => c?.plugins).once()
  const allow = plugins?.allow
  const deny = plugins?.deny
  const nextAllow =
    allow?.length && !allow.some((entry) => pluginPolicyId(entry) === id)
      ? [...allow, id]
      : allow
  const nextDeny = deny?.filter((entry) => pluginPolicyId(entry) !== id)
  const needsEnable = plugins?.entries?.[id]?.enabled !== true
  if (nextAllow === allow && nextDeny?.length === deny?.length && !needsEnable)
    return

  await openclawJson.merge(effects, {
    plugins: {
      ...(nextAllow !== allow ? { allow: nextAllow } : {}),
      ...(nextDeny?.length !== deny?.length ? { deny: nextDeny } : {}),
      entries: { [id]: { enabled: true } },
    },
  })

  // Best-effort: rebuild the persisted registry so it agrees with the config.
  try {
    const refresh = await runOpenclawCliStopped(effects, `${id}-registry`, [
      'plugins',
      'registry',
      '--refresh',
    ])
    if (refresh.exitCode !== 0) {
      console.warn(
        `Could not refresh the plugin registry: exit ${refresh.exitCode}`,
      )
    }
  } catch (err) {
    console.warn(
      `Could not refresh the plugin registry: ${(err as Error).message}`,
    )
  }
}

/** Keep an up-to-date build and enable it on explicit configuration. */
export async function ensurePlugin(
  effects: T.Effects,
  plugin: ChannelPlugin,
): Promise<void> {
  if (!(await stoppedPluginIsCurrent(effects, plugin)))
    await installPlugin(effects, plugin, '--accept-capabilities')
  await repairPluginPolicy(effects, plugin.id)
}

/** Whether an install was attempted without changing plugin activation policy. */
export async function upgradePluginForUpdate(
  effects: T.Effects,
  plugin: ChannelPlugin,
): Promise<boolean> {
  if ((await stoppedPluginIsCurrent(effects, plugin)) !== false) return false
  try {
    await installPlugin(effects, plugin, '--no-enable')
  } catch (err) {
    console.warn(
      `Could not upgrade the ${plugin.id} plugin: ${(err as Error).message}`,
    )
  }
  // OpenClaw can report failure after publishing the plugin.
  return true
}

/**
 * Package-downgrade path: put back the build the older OpenClaw can load,
 * without changing plugin activation policy. Best effort: the older OpenClaw
 * replaces a plugin it cannot load by itself, but only after it has started
 * without the channel.
 */
export async function pinPluginForDowngrade(
  effects: T.Effects,
  plugin: ChannelPlugin,
  version: string,
): Promise<void> {
  const installed = listedVersion(
    await runOpenclawCliStopped(effects, `${plugin.id}-list`, PLUGIN_LIST_ARGS),
    plugin.id,
  )
  if (!installed || installed === version) return
  try {
    await installPlugin(
      effects,
      { ...plugin, minVersion: version },
      '--no-enable',
    )
  } catch (err) {
    console.warn(
      `Could not put back ${plugin.id} ${version}: ${(err as Error).message}`,
    )
  }
}

/** Best-effort uninstall. */
export async function uninstallPlugin(
  effects: T.Effects,
  id: string,
): Promise<void> {
  try {
    await runOpenclawCliStopped(effects, `${id}-uninstall`, [
      'plugins',
      'uninstall',
      id,
      '--force',
    ])
  } catch (err) {
    console.warn(`Could not uninstall ${id}: ${(err as Error).message}`)
  }
}
