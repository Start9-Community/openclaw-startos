import { mkdir, readFile, writeFile } from 'fs/promises'
import { installRootCA } from './actions/loginToOs'
import { authProfilesJson } from './fileModels/authProfiles.json'
import { openclawJson } from './fileModels/openclaw.json'
import { startCliConfigYaml } from './fileModels/startCliConfig.yaml'
import { i18n } from './i18n'
import { uiHostId, uiInterfaceId } from './interfaces'
import { sdk } from './sdk'
import { CHOWN_DATA, mainMounts, RECOVER_GATEWAY_LOCK, uiPort } from './utils'
import { simplexProxyRoute, withSimplexMounts } from './simplex'
import { signalProxyRoute, withSignalMounts } from './signal'
import { requestSignalPluginUpgrade } from './actions/configureSignal'
import { ensureSnapshotAutomation } from './snapshotAutomation'
import { requestSimplexPluginUpgrade } from './actions/configureSimplex'
import { refreshLocalBackends } from './localBackends'
import { mountSharedVolumes, sharedVolumesSection } from './sharedVolumes'
import {
  BRIDGE_PROXY_ID,
  BridgeProxyRoute,
  bridgeProxyExec,
  bridgeProxyReady,
  withBridgeProxyAssets,
} from './bridgeProxy'

// Maps each provider's auth-profile id to the env var OpenClaw reads its API
// key from. Keep in sync with MANAGED_PROVIDERS in configureApiCredentials.ts.
const providerKeyEnvVar: Record<string, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  google: 'GEMINI_API_KEY',
  xai: 'XAI_API_KEY',
  'ollama-cloud': 'OLLAMA_API_KEY',
}

export const main = sdk.setupMain(async ({ effects }) => {
  console.info(i18n('Starting OpenClaw Gateway!'))

  // Read password for gateway auth (set via critical task during init)
  await openclawJson.read((c) => c.gateway.auth.password).const(effects)

  // OpenClaw reads provider API keys from env, not the auth-profiles.json that
  // Configure AI Provider writes — bridge stored API keys to the gateway env.
  const profiles =
    (await authProfilesJson.read((p) => p.profiles).const(effects)) ?? {}
  const providerKeyEnv: Record<string, string> = {}
  for (const [provider, varName] of Object.entries(providerKeyEnvVar)) {
    const profile = profiles[`${provider}:default`]
    if (profile?.type === 'token' && profile.token) {
      providerKeyEnv[varName] = profile.token
    }
  }

  // Get the OS IP to construct the host URL
  const osIp = await sdk.getOsIp(effects)

  // Ensure .startos directory exists
  await mkdir(sdk.volumes.main.subpath('.startos'), { recursive: true })

  // Update start-cli config with host URL
  await startCliConfigYaml.merge(effects, { host: `https://${osIp}` })

  // The gateway's own LXC-bridge (lxcbr0) address for its `ui` interface, e.g.
  // `http://10.0.3.1:18789`: the in-box health check target, and the address
  // StartOS's reverse proxy connects from, which OpenClaw must be told to trust.
  const bridge = await sdk.host
    .getOwn(effects, uiHostId, (host) => {
      const addressInfo = Object.values(host?.bindings ?? {})
        .flatMap((b) => Object.values(b.interfaces))
        .find((i) => i.id === uiInterfaceId)?.addressInfo
      const addresses = addressInfo
        ?.filter({ kind: 'bridge', predicate: (h) => !h.ssl })
        .filter({ kind: 'ipv4' })
      return {
        url: addresses?.format('urlstring')[0],
        proxies:
          addresses?.format('hostname-info').map((h) => h.hostname) ?? [],
        // The bridge keeps the list nonempty when every off-box address is
        // disabled: OpenClaw stands in for an empty list only at start, and
        // refuses its own later config writes (`/model`) against one.
        origins: [
          ...new Set(
            addressInfo
              ?.filter({ exclude: { kind: ['localhost', 'link-local'] } })
              .format('urlstring')
              .map((u) => new URL(u).origin) ?? [],
          ),
        ],
      }
    })
    .const()

  // Unattributed forwarded headers get a 403 (`proxy_attribution_required`).
  await openclawJson.merge(effects, {
    gateway: {
      trustedProxies: bridge.proxies,
      controlUi: { allowedOrigins: bridge.origins },
    },
  })

  await refreshLocalBackends(effects)

  // Base volume mount, then let each optional integration append its own mounts
  // when enabled (each returns mounts unchanged when disabled).
  const mountIntegrations = [withSimplexMounts, withSignalMounts]
  let mounts = mainMounts()
  for (const appendMounts of mountIntegrations) {
    mounts = await appendMounts(effects, mounts)
  }

  // Each optional integration routes its gated bridge through the loopback
  // proxy. No routes, no proxy.
  const routeIntegrations = [simplexProxyRoute, signalProxyRoute]
  const proxyRoutes: BridgeProxyRoute[] = []
  for (const route of routeIntegrations) {
    const resolved = await route(effects)
    if (resolved) proxyRoutes.push(resolved)
  }
  if (proxyRoutes.length) mounts = withBridgeProxyAssets(mounts)

  const openclawSub = sdk.SubContainer.of(
    effects,
    { imageId: 'openclaw' },
    mounts,
    'openclaw-sub',
  )

  // Folders the owner shares with the agent, mounted before anything starts.
  const shared = await mountSharedVolumes(effects, openclawSub)
  const sharedNames = (volumes: { name: string }[]) =>
    volumes.map((v) => v.name).join(', ')

  return (
    sdk.Daemons.of(effects)
      .addOneshot('install-root-ca', {
        subcontainer: openclawSub,
        exec: {
          fn: async (subcontainer) => {
            await installRootCA(effects, subcontainer)
            return null
          },
        },
        requires: [],
      })
      // OpenClaw runs as `node` (uid 1000) and expects its state/plugins owned by
      // that uid, so /data is node-owned and every openclaw/start-cli exec runs as
      // node. Only root can chown, so this oneshot (and the CA install) stay root.
      .addOneshot('chown', {
        subcontainer: openclawSub,
        exec: {
          command: CHOWN_DATA,
          user: 'root',
        },
        requires: [],
      })
      .addDaemon(BRIDGE_PROXY_ID, () =>
        proxyRoutes.length
          ? {
              subcontainer: openclawSub,
              exec: bridgeProxyExec(proxyRoutes),
              ready: {
                display: i18n('Bridge Proxy'),
                fn: () => bridgeProxyReady(effects, proxyRoutes),
              },
              requires: [],
            }
          : null,
      )
      // No `--verbose`: since 2026.9.7 it logs the event-loop sampler 50 times a second.
      .addDaemon('primary', {
        subcontainer: openclawSub,
        exec: {
          // Clears the lock a gateway that died uncleanly left, or this one
          // would refuse to start.
          command: [
            'sh',
            '-c',
            `${RECOVER_GATEWAY_LOCK}; exec openclaw gateway --port ${uiPort} --bind lan --allow-unconfigured`,
          ],
          user: 'node',
          env: {
            HOME: '/data',
            OPENCLAW_STATE_DIR: '/data/.openclaw',
            NODE_EXTRA_CA_CERTS: '/etc/ssl/certs/ca-certificates.crt',
            ...providerKeyEnv,
          },
        },
        ready: {
          display: i18n('Web Interface'),
          fn: () =>
            bridge.url
              ? sdk.healthCheck.checkWebUrl(effects, `${bridge.url}/healthz`, {
                  successMessage: i18n('OpenClaw Gateway is ready'),
                  errorMessage: i18n('OpenClaw Gateway is not ready'),
                })
              : Promise.resolve({
                  result: 'starting' as const,
                  message: i18n('OpenClaw Gateway is not ready'),
                }),
          gracePeriod: 40_000,
        },
        requires: [
          'install-root-ca',
          'chown',
          ...(proxyRoutes.length ? [BRIDGE_PROXY_ID] : []),
        ],
      })
      // Present only while a volume is granted. Decided once per start: a
      // volume coming or going re-runs main.
      .addHealthCheck('shared-volumes', () =>
        shared.mounted.length + shared.unavailable.length
          ? {
              ready: {
                display: i18n('Shared Volumes'),
                gracePeriod: 0,
                trigger: sdk.trigger.onceTrigger,
                fn: () =>
                  shared.unavailable.length
                    ? {
                        result: 'failure' as const,
                        message: i18n('Not available: ${names}', {
                          names: sharedNames(shared.unavailable),
                        }),
                      }
                    : {
                        result: 'success' as const,
                        message: i18n(
                          'Available to the agent in /mnt/volumes: ${names}',
                          { names: sharedNames(shared.mounted) },
                        ),
                      },
              },
              requires: [],
            }
          : null,
      )
      .addOneshot('check-simplex-plugin', {
        subcontainer: openclawSub,
        exec: {
          fn: (subcontainer) =>
            requestSimplexPluginUpgrade(effects, subcontainer),
        },
        requires: ['primary'],
      })
      .addOneshot('check-signal-plugin', {
        subcontainer: openclawSub,
        exec: {
          fn: (subcontainer) =>
            requestSignalPluginUpgrade(effects, subcontainer),
        },
        requires: ['primary'],
      })
      .addOneshot('snapshot-automation', {
        subcontainer: openclawSub,
        exec: { fn: ensureSnapshotAutomation },
        requires: ['primary'],
      })
      .addOneshot('server-state-snapshot', {
        subcontainer: openclawSub,
        exec: {
          fn: async (subcontainer) => {
            const execOpts = { user: 'node' as const, env: { HOME: '/data' } }
            const commands: [string, string[]][] = [
              ['Server Metrics', ['start-cli', 'server', 'metrics']],
              ['Server Time', ['start-cli', 'server', 'time']],
              ['Package List', ['start-cli', 'package', 'list']],
              ['Package Stats', ['start-cli', 'package', 'stats']],
              ['Notifications', ['start-cli', 'notification', 'list']],
              ['Network Gateways', ['start-cli', 'net', 'gateway', 'list']],
              [
                'Disk List',
                [
                  'start-cli',
                  'db',
                  'dump',
                  '--format',
                  'json',
                  '--include',
                  '/disks',
                ],
              ],
              ['Backup Targets', ['start-cli', 'backup', 'target', 'list']],
            ]

            const sections: string[] = []
            for (const [label, cmd] of commands) {
              const result = await subcontainer.exec(cmd, execOpts)
              const output =
                result.exitCode === 0
                  ? String(result.stdout).trim() || '_No output_'
                  : `_Command failed (exit ${result.exitCode}): ${String(result.stderr).trim()}_`
              sections.push(`### ${label}\n\n\`\`\`\n${output}\n\`\`\``)
            }

            sections.push(sharedVolumesSection(shared))

            const stateBlock =
              '## Server State Snapshot\n\n' +
              `_Captured at startup: ${new Date().toISOString()}_\n\n` +
              sections.join('\n\n') +
              '\n'

            const memoryPath = sdk.volumes.main.subpath(
              '.openclaw/workspace/MEMORY.md',
            )
            const existing = await readFile(memoryPath, 'utf-8').catch(() => '')
            const marker = '## Server State Snapshot'
            const idx = existing.indexOf(marker)
            const before =
              idx >= 0 ? existing.slice(0, idx).trimEnd() : existing.trimEnd()
            const updated = before ? before + '\n\n' + stateBlock : stateBlock
            await writeFile(memoryPath, updated)

            return null
          },
        },
        requires: ['primary'],
      })
  )
})
