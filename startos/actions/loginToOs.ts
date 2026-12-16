import { sdk } from '../sdk'
import { startCliConfigYaml } from '../fileModels/startCliConfig.yaml'
import { writeServerState } from '../serverState'
import { reconcileSnapshotAutomation } from '../snapshotAutomation'
import { mainMounts, runOpenclawCli } from '../utils'
import { SubContainer } from '@start9labs/start-sdk'
import { appendFile } from 'fs/promises'
import { T } from '@start9labs/start-sdk'
import { i18n } from '../i18n'

const { InputSpec, Value } = sdk

const inputSpec = InputSpec.of({
  masterPassword: Value.text({
    name: i18n('StartOS Master Password'),
    description: i18n(
      'Used once to log start-cli in; OpenClaw keeps the resulting key, not the password.',
    ),
    required: true,
    default: null,
    placeholder: i18n('Enter master password'),
    masked: true,
  }),
})

export const loginToOs = sdk.Action.withInput(
  'login-to-os',

  async ({ effects }) => ({
    name: i18n('Login to StartOS'),
    description: i18n('Authenticate start-cli with your StartOS server'),
    warning: i18n(
      'This will give root access to your StartOS server to this package. Only do this for a server designated for development purposes.',
    ),
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  inputSpec,

  async () => ({}),

  async ({ effects, input }) => {
    // Get the host URL from config
    const config = await startCliConfigYaml.read((c) => c).once()
    const host = config?.host

    if (!host) {
      throw new Error(
        i18n(
          'No host configured. The host URL is set automatically from the OS IP address.',
        ),
      )
    }

    // Run start-cli login command
    const result = await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'openclaw' },
      mainMounts(),
      'start-cli-login',
      async (subc) => {
        await installRootCA(effects, subc)
        // Runnable before the first start, so establish the ownership the
        // daemon's chown oneshot would otherwise provide.
        await subc.execFail(['chown', '-R', 'node:node', '/data/.startos'], {
          user: 'root',
        })
        const login = await subc.exec(['start-cli', 'auth', 'login'], {
          user: 'node',
          env: { HOME: '/data', PASSWORD: input.masterPassword },
        })
        // The first snapshot, so the agent has one before the next start.
        if (login.exitCode === 0) {
          try {
            await writeServerState(subc)
          } catch (e) {
            console.warn(`Could not write the server snapshot: ${String(e)}`)
          }
        }
        return login
      },
    )

    if (result.exitCode !== 0) {
      throw new Error(
        i18n('Login failed') +
          `: ${String(result.stderr || result.stdout || i18n('Unknown error'))}`,
      )
    }

    // Adds the daily refresh now if the gateway is running; otherwise the next
    // start does.
    await reconcileStartOsAccess(effects)

    return {
      version: '1' as const,
      title: i18n('Login Successful'),
      message: i18n('start-cli is now authenticated with your StartOS server.'),
      result: null,
    }
  },
)

/** Best effort: the next start reconciles whatever this could not. */
export async function reconcileStartOsAccess(effects: T.Effects) {
  try {
    await reconcileSnapshotAutomation((args) =>
      runOpenclawCli(effects, 'snapshot-automation', ['cron', ...args], 60_000),
    )
  } catch (e) {
    console.warn(`Could not reconcile the snapshot automation: ${String(e)}`)
  }
}

export async function installRootCA(
  effects: T.Effects,
  subcontainer: SubContainer<typeof sdk.manifest>,
) {
  // Only the root of the chain is wanted, so the hostname requested is
  // immaterial — but it must be one the OS still issues for.
  const certs = await sdk.getSslCertificate(effects, ['127.0.0.1']).const()
  const [rootCa] = certs.slice(-1)

  await subcontainer.writeFile(
    '/usr/share/ca-certificates/startos-root-ca.crt',
    rootCa,
  )
  const rootfs = await subcontainer.rootfs
  await appendFile(
    `${rootfs}/etc/ca-certificates.conf`,
    'startos-root-ca.crt\n',
  )

  // Install StartOS root CA to system trust store
  await subcontainer.execFail(['update-ca-certificates'], { user: 'root' })
}
