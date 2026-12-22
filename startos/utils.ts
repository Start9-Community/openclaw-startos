import { T, z } from '@start9labs/start-sdk'
import * as fs from 'node:fs/promises'
import { sdk } from './sdk'

export const uiPort = 18789

// start-cli release whose binary the image installs (see UPDATING.md).
export const START_CLI_VERSION = '3.0.0'

export function mainMounts() {
  return sdk.Mounts.of().mountVolume({
    volume: sdk.volumes.main,
    subpath: null,
    mountpoint: '/data',
    readonly: false,
  })
}

// Doctor budgets 30s of integrity scans per database before it migrates anything.
export const DOCTOR_TIMEOUT_MS = 1_800_000

export const OPENCLAW_CLI_ENV = {
  HOME: '/data',
  OPENCLAW_STATE_DIR: '/data/.openclaw',
}

// The gateway runs as `node` and needs /data to be its own. `main` runs this
// before every start; init and actions write files as root in between.
export const CHOWN_DATA: [string, ...string[]] = [
  'chown',
  '-R',
  'node:node',
  '/data',
]

// A gateway that died uncleanly leaves its state lock behind, and OpenClaw
// cannot tell from another PID namespace (each subcontainer has its own) that
// the holder is gone, so it refuses to start or to touch state. StartOS runs
// one gateway at a time, so a lock found while it is stopped is stale. Never
// run this beside a live gateway.
export const RECOVER_GATEWAY_LOCK = `fp=$(openclaw gateway recover-lock --json 2>/dev/null | jq -r 'select(.present).confirmation // empty' 2>/dev/null); [ -z "$fp" ] || openclaw gateway recover-lock --confirm "$fp"`

// `node` because OpenClaw refuses state and plugins the gateway's uid does not
// own; the timeout clears `exec`'s 30s SIGKILL default.
function execInTemp(
  effects: T.Effects,
  name: string,
  command: [string, ...string[]],
  timeoutMs: number,
  env: Record<string, string>,
  chownFirst = false,
) {
  return sdk.SubContainer.withTemp(
    effects,
    { imageId: 'openclaw' },
    mainMounts(),
    name,
    async (subc) => {
      if (chownFirst)
        await subc.execFail(CHOWN_DATA, { user: 'root', timeout: timeoutMs })
      return subc.exec(command, {
        user: 'node',
        env: { ...OPENCLAW_CLI_ENV, ...env },
        timeout: timeoutMs,
      })
    },
  )
}

/**
 * Run the CLI in a temporary subcontainer. Beside a running gateway only what
 * the gateway answers works (`devices`, `cron`, `gateway call`): from this PID
 * namespace, any command that reads or writes state itself (`plugins`,
 * `doctor`, `models status`) is refused while the gateway holds its lock.
 */
export async function runOpenclawCli(
  effects: T.Effects,
  name: string,
  args: string[],
  timeoutMs = 600_000,
  env: Record<string, string> = {},
) {
  return execInTemp(effects, name, ['openclaw', ...args], timeoutMs, env)
}

/** Run the CLI with the service stopped, clearing a stale gateway lock first. */
export async function runOpenclawCliStopped(
  effects: T.Effects,
  name: string,
  args: string[],
  timeoutMs = 600_000,
  env: Record<string, string> = {},
) {
  // Chowns first: before the first start nothing has, and the CLI cannot
  // create its lock under a root-owned state dir.
  return execInTemp(
    effects,
    name,
    ['sh', '-c', `${RECOVER_GATEWAY_LOCK}; exec openclaw "$@"`, 'sh', ...args],
    timeoutMs,
    env,
    true,
  )
}

const credentialsSchema = z.object({ apiKey: z.string().min(1) })

/** Reads the dependency's published API key. Null when unavailable. */
export async function readDependencyApiKey(
  effects: T.Effects,
  dependencyId: string,
): Promise<string | null> {
  try {
    return await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'openclaw' },
      sdk.Mounts.of().mountDependency({
        dependencyId,
        volumeId: 'public',
        subpath: null,
        mountpoint: '/public',
        readonly: true,
      }),
      `${dependencyId}-creds`,
      async (sub) => {
        const raw = await fs.readFile(
          sub.subpath('/public/credentials.json'),
          'utf8',
        )
        return credentialsSchema.parse(JSON.parse(raw)).apiKey
      },
    )
  } catch {
    return null
  }
}
