import { T, SubContainer } from '@start9labs/start-sdk'
import { manifest } from './manifest'
import { i18n } from './i18n'
import { openclawJson } from './fileModels/openclaw.json'
import { OPENCLAW_CLI_ENV, runOpenclawCliStopped } from './utils'

// Channel plugins the package installs for the user (SimpleX, Signal).

export type ChannelPlugin = {
  id: string
  /** npm package name; installed as `npm:<name>@<minVersion>`. */
  name: string
  /** Oldest build that loads on this OpenClaw; `plugins install` takes no ranges. */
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

/** A plugin's version in `plugins list --json` output; undefined if not listed. */
function listedVersion(listStdout: string, id: string): string | undefined {
  try {
    const parsed = JSON.parse(listStdout || '{}')
    const plugins = Array.isArray(parsed) ? parsed : (parsed.plugins ?? [])
    return plugins.find((p: { id?: string }) => p?.id === id)?.version
  } catch {
    return undefined
  }
}

/**
 * Whether the plugin is current, probed in the running container.
 * `undefined` means the probe failed, which says nothing about the plugin.
 */
export async function pluginIsCurrent(
  subcontainer: SubContainer<typeof manifest>,
  plugin: ChannelPlugin,
): Promise<boolean | undefined> {
  const list = await subcontainer.exec(
    ['openclaw', 'plugins', 'list', '--json'],
    { user: 'node', env: OPENCLAW_CLI_ENV },
  )
  if (list.exitCode !== 0) return undefined
  return meetsMinVersion(
    listedVersion(String(list.stdout || ''), plugin.id),
    plugin.minVersion,
  )
}

/** Install the pinned build, throwing the output tail on failure. */
async function installPlugin(
  effects: T.Effects,
  plugin: ChannelPlugin,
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
      '--accept-capabilities',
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

/**
 * Enable an installed plugin and name it in a restrictive allowlist, as
 * `plugins install` would have. An absent or empty `allow` means unrestricted,
 * so no list is created.
 */
async function repairPluginPolicy(
  effects: T.Effects,
  id: string,
): Promise<void> {
  const plugins = await openclawJson.read((c) => c?.plugins).once()
  const allow = plugins?.allow
  const needsAllow =
    Array.isArray(allow) && allow.length > 0 && !allow.includes(id)
  const needsEnable = plugins?.entries?.[id]?.enabled !== true
  if (!needsAllow && !needsEnable) return

  await openclawJson.merge(effects, {
    plugins: {
      // The merge replaces arrays, so write the whole list.
      ...(needsAllow ? { allow: [...(allow as string[]), id] } : {}),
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

/**
 * Install the plugin unless a new-enough build is present; a newer one the
 * operator installed is kept. Returns true when it installed.
 */
export async function ensurePlugin(
  effects: T.Effects,
  plugin: ChannelPlugin,
): Promise<boolean> {
  const list = await runOpenclawCliStopped(effects, `${plugin.id}-list`, [
    'plugins',
    'list',
    '--json',
  ])
  const installed =
    list.exitCode === 0
      ? listedVersion(String(list.stdout || ''), plugin.id)
      : undefined
  if (!meetsMinVersion(installed, plugin.minVersion)) {
    await installPlugin(effects, plugin)
    return true
  }
  await repairPluginPolicy(effects, plugin.id)
  return false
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
