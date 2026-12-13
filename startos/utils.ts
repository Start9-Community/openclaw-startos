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
 * Run the CLI beside a running gateway. Only for commands the gateway answers
 * (`devices`, `cron`): from this PID namespace, any that reads or writes state
 * itself (`plugins`, `doctor`) fails while the gateway holds its lock.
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

/** The JSON file, and the field in it, where a dependency keeps its API key. */
export type DependencyKeySource = {
  volumeId: string
  file: string
  field: string
}

// The key a dependency publishes for its dependents (e.g. vLLM).
const PUBLISHED_KEY: DependencyKeySource = {
  volumeId: 'public',
  file: 'credentials.json',
  field: 'apiKey',
}

/**
 * Read the API key a dependency keeps on one of its volumes — by default the
 * one it publishes on `public` (e.g. vLLM's `credentials.json`). Mounts that
 * volume into a transient subcontainer via `Mounts.mountDependency` — reading
 * a dependency's volume needs no volume of our own. Returns null if
 * unavailable (dependency not installed/running, file missing, or no key).
 */
export async function readDependencyApiKey(
  effects: T.Effects,
  dependencyId: string,
  source: DependencyKeySource = PUBLISHED_KEY,
): Promise<string | null> {
  try {
    return await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'openclaw' },
      sdk.Mounts.of().mountDependency({
        dependencyId,
        volumeId: source.volumeId,
        subpath: null,
        mountpoint: '/dependency',
        readonly: true,
      }),
      `${dependencyId}-creds`,
      async (sub) => {
        const raw = await fs.readFile(
          sub.subpath(`/dependency/${source.file}`),
          'utf8',
        )
        const key = z.record(z.string(), z.unknown()).parse(JSON.parse(raw))[
          source.field
        ]
        return typeof key === 'string' && key ? key : null
      },
    )
  } catch {
    return null
  }
}

// The daily snapshot automation's message, unchanged from the heartbeat prompt
// it replaces.
export const SNAPSHOT_PROMPT = `Refresh the 3 most dynamic subsections of the Server State Snapshot in MEMORY.md. Run these commands, then update **only** the corresponding subsections below \`## Server State Snapshot\`. Preserve all other subsections and content in MEMORY.md.

1. \`start-cli server metrics\` — update \`### Server Metrics\`
2. \`start-cli package list\` — update \`### Package List\`
3. \`start-cli notification list\` — update \`### Notifications\`

Update the timestamp line to \`_Captured at heartbeat: <current timestamp>_\`.

Follow the heartbeat monitor scratch context when provided. When done, reply NO_REPLY.`
