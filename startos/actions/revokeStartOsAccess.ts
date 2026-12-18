import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { removeServerState, START_CLI_AUTH_FILES } from '../serverState'
import { mainMounts } from '../utils'
import { installRootCA, reconcileStartOsAccess } from './loginToOs'

const startCliAuthPaths = START_CLI_AUTH_FILES.map(
  (file) => `/data/.startos/${file}`,
)

export const revokeStartOsAccess = sdk.Action.withoutInput(
  'revoke-startos-access',

  async ({ effects }) => ({
    name: i18n('Revoke StartOS Access'),
    description: i18n(
      "Remove OpenClaw's stored start-cli authentication so it can no longer administer this StartOS server",
    ),
    warning: i18n(
      'OpenClaw will lose StartOS administrative access until you run Login to StartOS again.',
    ),
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  async ({ effects }) => {
    await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'openclaw' },
      mainMounts(),
      'start-cli-revoke',
      async (subc) => {
        // Logout needs the key that it unenrolls.
        // Local key removal must succeed even when the server is unreachable.
        try {
          await installRootCA(effects, subc)
          await subc.execFail(['start-cli', 'auth', 'logout'], {
            user: 'node',
            env: { HOME: '/data' },
          })
        } catch (e) {
          console.warn(
            'Server-side un-enrollment failed; removing the key anyway',
          )
          console.warn(String(e))
        }

        await subc.execFail(['rm', '-f', ...startCliAuthPaths], {
          user: 'root',
        })
        // The snapshot exists only while access does.
        await removeServerState()
      },
    )

    // Without access the daily refresh has nothing to do.
    await reconcileStartOsAccess(effects)

    return {
      version: '1' as const,
      title: i18n('StartOS Access Revoked'),
      message: i18n(
        "OpenClaw's stored start-cli authentication was removed. Run Login to StartOS to grant access again.",
      ),
      result: null,
    }
  },
)
