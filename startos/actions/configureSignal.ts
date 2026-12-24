import { T, SubContainer } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { manifest } from '../manifest'
import { i18n } from '../i18n'
import { signalJson } from '../fileModels/signal.json'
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
  SIGNAL_BRIDGE_ID,
  SIGNAL_TRANSPORT,
  signalBridgeAddressOnce,
} from '../signal'

const { InputSpec, Value, Variants } = sdk

// Official plugins are released with OpenClaw and require that release, so
// `minVersion` moves with `OPENCLAW_VERSION` in the Dockerfile.
export const SIGNAL_PLUGIN: ChannelPlugin = {
  id: 'signal',
  name: '@openclaw/signal',
  minVersion: '2026.12.17',
  installError: () => i18n('Could not install the Signal plugin'),
}

/** Package-update path; see `upgradeSimplexPluginForUpdate`. */
export async function upgradeSignalPluginForUpdate(
  effects: T.Effects,
): Promise<boolean> {
  if (!(await signalJson.read((c) => c).once())?.enabled) return false
  return upgradePluginForUpdate(effects, SIGNAL_PLUGIN)
}

/** Startup check; see `requestSimplexPluginUpgrade`. */
export async function requestSignalPluginUpgrade(
  effects: T.Effects,
  subcontainer: SubContainer<typeof manifest>,
): Promise<null> {
  if (!(await signalJson.read((c) => c).once())?.enabled) return null
  if ((await pluginIsCurrent(subcontainer, SIGNAL_PLUGIN)) !== false)
    return null

  await sdk.action.createOwnTask(effects, configureSignal, 'important', {
    reason: i18n('Submit Configure Signal to upgrade the Signal plugin'),
  })
  return null
}

/** allowFrom entries as trimmed strings, without the `open` wildcard. */
const listedSenders = (entries: (string | number)[] | undefined) =>
  (entries ?? []).map((e) => String(e).trim()).filter((e) => e && e !== '*')

const inputSpec = InputSpec.of({
  channel: Value.union({
    name: i18n('Enable Signal Channel'),
    description: i18n(
      '- Disabled: removes the Signal channel and uninstalls the Signal plugin\n- Enabled: installs the Signal plugin, which can take a few minutes, and connects it to the Signal Messenger Bridge, which must be installed and running with a Signal account linked',
    ),
    default: 'disabled',
    variants: Variants.of({
      disabled: { name: i18n('Disabled'), spec: InputSpec.of({}) },
      enabled: {
        name: i18n('Enabled'),
        spec: InputSpec.of({
          account: Value.text({
            name: i18n('Signal Number'),
            description: i18n(
              'The phone number of the Signal account linked in Signal Messenger Bridge, in international format.',
            ),
            required: true,
            default: null,
            masked: false,
            placeholder: '+15551234567',
            patterns: [
              {
                regex: '^\\+[1-9][0-9]{6,14}$',
                description: i18n(
                  'Enter the number in international format, for example +15551234567.',
                ),
              },
            ],
          }),
          dmPolicy: Value.select({
            name: i18n('DM Policy'),
            description: i18n(
              'Who can message your agent directly.\n- Pairing: a new contact gets a code on first contact and can chat once you approve it\n- Allowlist: only the numbers in Allowed Phone Numbers\n- Open: anyone can message your agent',
            ),
            default: 'pairing',
            values: {
              pairing: i18n('Pairing (approve code on first contact)'),
              allowlist: i18n('Allowlist (only allowed numbers)'),
              open: i18n('Open (anyone can DM)'),
            },
          }),
          allowFrom: Value.text({
            name: i18n('Allowed Phone Numbers'),
            description: i18n(
              'Comma-separated phone numbers in international format (e.g. +15551234567,+15559876543). Required with Allowlist; with Pairing, these numbers need no code.',
            ),
            required: false,
            default: null,
            masked: false,
            placeholder: '+15551234567,+15559876543',
          }),
        }),
      },
    }),
  }),
})

export const configureSignal = sdk.Action.withInput(
  'configure-signal',
  async () => ({
    name: i18n('Configure Signal'),
    description: i18n(
      'Enable the Signal channel and configure how it handles direct messages.',
    ),
    warning: null,
    // The plugin CLI cannot touch state while the gateway holds its lock.
    allowedStatuses: 'only-stopped',
    group: i18n('Channels'),
    visibility: 'enabled',
  }),
  inputSpec,
  async ({ effects }) => {
    const enabled = !!(await signalJson.read((c) => c).const(effects))?.enabled
    const signal = await openclawJson
      .read((c) => c?.channels?.signal)
      .const(effects)
    // A channel written by hand before this action existed prefills as enabled.
    if (!enabled && !signal)
      return { channel: { selection: 'disabled' as const, value: {} } }
    const stored = signal?.dmPolicy
    return {
      channel: {
        selection: 'enabled' as const,
        value: {
          account: signal?.account,
          dmPolicy:
            stored === 'open'
              ? ('open' as const)
              : stored === 'allowlist'
                ? ('allowlist' as const)
                : ('pairing' as const),
          allowFrom: listedSenders(signal?.allowFrom).join(', ') || null,
        },
      },
    }
  },
  async ({ effects, input }) => {
    if (input.channel.selection === 'enabled') {
      const { account, dmPolicy } = input.channel.value
      const listed = listedSenders(
        (input.channel.value.allowFrom ?? '').split(','),
      )
      if (dmPolicy === 'allowlist' && !listed.length) {
        throw new Error(
          i18n(
            'Enter at least one number in Allowed Phone Numbers to use the Allowlist policy.',
          ),
        )
      }

      if (!(await signalBridgeAddressOnce(effects))) {
        throw new Error(
          i18n(
            'The Signal Messenger Bridge is not reachable on the internal network. Make sure it is installed and running, then try again.',
          ),
        )
      }
      if (!(await readDependencyApiKey(effects, SIGNAL_BRIDGE_ID))) {
        throw new Error(
          i18n(
            'The Signal Messenger Bridge has not published an API key for OpenClaw. Update it to 0.101:2 or later, then try again.',
          ),
        )
      }

      await ensurePlugin(effects, SIGNAL_PLUGIN)

      await openclawJson.merge(effects, {
        channels: {
          signal: {
            enabled: true,
            account,
            dmPolicy,
            // OpenClaw drops DMs under `open` unless allowFrom holds "*".
            // Group settings (groupPolicy, groupAllowFrom) are left as they are.
            allowFrom: dmPolicy === 'open' ? [...listed, '*'] : listed,
            transport: SIGNAL_TRANSPORT,
          },
        },
      })

      await signalJson.write(effects, { enabled: true })

      return null
    }

    // StartOS state first, then the best-effort plugin uninstall.
    await signalJson.write(effects, { enabled: false })

    const cfg = await openclawJson.read((c) => c).once()
    if (cfg?.channels && 'signal' in cfg.channels) {
      const channels = { ...cfg.channels }
      delete (channels as Record<string, unknown>).signal
      await openclawJson.write(effects, { ...cfg, channels })
    }

    await uninstallPlugin(effects, SIGNAL_PLUGIN.id)

    return null
  },
)
