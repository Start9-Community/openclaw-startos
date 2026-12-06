import { T, SubContainer } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { manifest } from '../manifest'
import { i18n } from '../i18n'
import { simplexJson } from '../fileModels/simplex.json'
import { openclawJson } from '../fileModels/openclaw.json'
import { readDependencyApiKey } from '../utils'
import {
  ChannelPlugin,
  ensurePlugin,
  pluginIsCurrent,
  uninstallPlugin,
  upgradePluginForUpdate,
} from '../plugins'
import {
  bridgeAddressOnce,
  SIMPLEX_BRIDGE_ID,
  SIMPLEX_WS_URL,
  INBOUND_MOUNTPOINT,
  OUTBOUND_MOUNTPOINT,
  BRIDGE_OUTBOUND_DIR,
} from '../simplex'

const { InputSpec, Value, Variants } = sdk

// `minVersion` must load on the pinned OpenClaw; see UPDATING.md for the check.
export const SIMPLEX_PLUGIN: ChannelPlugin = {
  id: 'openclaw-simplex',
  name: '@dangoldbj/openclaw-simplex',
  minVersion: '2.2.0',
  installError: () => i18n('Could not install the SimpleX plugin'),
}

/**
 * Package-update path: a migration cannot submit Configure SimpleX, so install
 * the pinned build here when the channel is on and its plugin is behind.
 * Returns true when installation was attempted, even if it reported an error.
 */
export async function upgradeSimplexPluginForUpdate(
  effects: T.Effects,
): Promise<boolean> {
  if (!(await simplexJson.read((c) => c).once())?.enabled) return false
  return upgradePluginForUpdate(effects, SIMPLEX_PLUGIN)
}

/**
 * Startup check: raise Configure SimpleX when the channel is on and its plugin
 * is missing or behind the pin, which an update cannot fix by itself.
 */
export async function requestSimplexPluginUpgrade(
  effects: T.Effects,
  subcontainer: SubContainer<typeof manifest>,
): Promise<null> {
  if (!(await simplexJson.read((c) => c).once())?.enabled) return null
  // A failed probe is no evidence about the plugin, so raise nothing.
  if ((await pluginIsCurrent(subcontainer, SIMPLEX_PLUGIN)) !== false)
    return null

  await sdk.action.createOwnTask(effects, configureSimplex, 'important', {
    reason: i18n('Submit Configure SimpleX to upgrade the SimpleX plugin'),
  })
  return null
}

const inputSpec = InputSpec.of({
  channel: Value.union({
    name: i18n('Enable SimpleX Channel'),
    description: i18n(
      '- Disabled: removes the SimpleX channel and uninstalls the openclaw-simplex plugin\n- Enabled: installs the openclaw-simplex plugin, which can take a few minutes, and connects it to the SimpleX Websocket Bridge, which must be installed and running',
    ),
    default: 'disabled',
    variants: Variants.of({
      disabled: { name: i18n('Disabled'), spec: InputSpec.of({}) },
      enabled: {
        name: i18n('Enabled'),
        spec: InputSpec.of({
          dmPolicy: Value.select({
            name: i18n('DM Policy'),
            description: i18n(
              'Who can message your agent directly.\n- Pairing: a new contact gets a code on first contact and can chat once you approve it\n- Open: anyone can message your agent',
            ),
            default: 'pairing',
            values: {
              pairing: i18n('Pairing (approve code on first contact)'),
              open: i18n('Open (anyone can DM)'),
            },
          }),
        }),
      },
    }),
  }),
})

export const configureSimplex = sdk.Action.withInput(
  'configure-simplex',
  async () => ({
    name: i18n('Configure SimpleX'),
    description: i18n(
      'Enable the SimpleX channel and configure how it handles direct messages.',
    ),
    warning: null,
    // The plugin CLI cannot touch state while the gateway holds its lock.
    allowedStatuses: 'only-stopped',
    group: i18n('Channels'),
    visibility: 'enabled',
  }),
  inputSpec,
  async ({ effects }) => {
    const enabled = !!(await simplexJson.read((c) => c).const(effects))?.enabled
    const dmPolicy = await openclawJson
      .read((c) => c?.channels?.['openclaw-simplex']?.dmPolicy)
      .const(effects)
    if (enabled) {
      const policy: 'pairing' | 'open' =
        dmPolicy === 'open' ? 'open' : 'pairing'
      return {
        channel: { selection: 'enabled' as const, value: { dmPolicy: policy } },
      }
    }
    return { channel: { selection: 'disabled' as const, value: {} } }
  },
  async ({ effects, input }) => {
    if (input.channel.selection === 'enabled') {
      const { dmPolicy } = input.channel.value

      // Fail early with a clear message if the bridge isn't installed, or is
      // too old to publish the key the proxy sends through its auth gate.
      if (!(await bridgeAddressOnce(effects))) {
        throw new Error(
          i18n(
            'The SimpleX Websocket Bridge is not reachable on the internal network. Make sure it is installed and running, then try again.',
          ),
        )
      }
      if (!(await readDependencyApiKey(effects, SIMPLEX_BRIDGE_ID))) {
        throw new Error(
          i18n(
            'The SimpleX Websocket Bridge has not published an API key for OpenClaw. Update it to 7.0.2:3 or later, then try again.',
          ),
        )
      }

      await ensurePlugin(effects, SIMPLEX_PLUGIN)

      // The channel dials the loopback proxy. filesFolder / outboundFolder are
      // our mounts of the bridge's dirs; outboundFolderOnClient is the outbound
      // dir as the bridge sees it.
      await openclawJson.merge(effects, {
        channels: {
          'openclaw-simplex': {
            enabled: true,
            dmPolicy,
            connection: {
              wsUrl: SIMPLEX_WS_URL,
              filesFolder: INBOUND_MOUNTPOINT,
              outboundFolder: OUTBOUND_MOUNTPOINT,
              outboundFolderOnClient: BRIDGE_OUTBOUND_DIR,
            },
          },
        },
      })

      await simplexJson.write(effects, { enabled: true })

      return null
    }

    // Disable in reverse order: drop the load-bearing StartOS state before the
    // best-effort plugin uninstall.
    await simplexJson.write(effects, { enabled: false })

    const cfg = await openclawJson.read((c) => c).once()
    if (cfg?.channels && 'openclaw-simplex' in cfg.channels) {
      const channels = { ...cfg.channels }
      delete (channels as Record<string, unknown>)['openclaw-simplex']
      await openclawJson.write(effects, { ...cfg, channels })
    }

    await uninstallPlugin(effects, SIMPLEX_PLUGIN.id)

    return null
  },
)
