import { T } from '@start9labs/start-sdk'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { dirname } from 'path'
import {
  COMMAND_ARGV,
  DECLARATION_KEY,
  isOwnedSnapshotJob,
  isSnapshotCommand,
  START_CLI_DIR,
} from '../bin/server-state-contract'
import { openclawJson } from './fileModels/openclaw.json'
import { sdk } from './sdk'
import { hasStartOsAccess } from './serverState'
import { mainMounts, OPENCLAW_CLI_ENV } from './utils'

// The daily automation that refreshes the server snapshot. Its payload is a
// command, the same script the package runs at each start, so it spends no
// model turn and needs no AI provider. It exists only while the owner has
// granted StartOS access. An automation the owner has edited is theirs and is
// left alone.

const DISMISSAL_MARKER = sdk.volumes.main.subpath(
  `${START_CLI_DIR}/snapshot-automation`,
)
// Older releases overwrite the dismissal marker, including on downgrade.
const LEGACY_JOB_ID_FILE = sdk.volumes.main.subpath(
  `${START_CLI_DIR}/snapshot-automation-job-id`,
)

// Through 2026.12.10 the automation was an agent turn with this prompt, which
// had the agent refresh a snapshot kept in MEMORY.md. Before OpenClaw 2026.11
// it was the heartbeat's prompt: doctor carried it over byte for byte into the
// automation it made of the heartbeat.
const LEGACY_SNAPSHOT_PROMPT = `Refresh the 3 most dynamic subsections of the Server State Snapshot in MEMORY.md. Run these commands, then update **only** the corresponding subsections below \`## Server State Snapshot\`. Preserve all other subsections and content in MEMORY.md.

1. \`start-cli server metrics\` — update \`### Server Metrics\`
2. \`start-cli package list\` — update \`### Package List\`
3. \`start-cli notification list\` — update \`### Notifications\`

Update the timestamp line to \`_Captured at heartbeat: <current timestamp>_\`.

Follow the heartbeat monitor scratch context when provided. When done, reply NO_REPLY.`

/** Runs `openclaw cron <args>` against the running gateway. */
export type CronCli = (args: string[]) => Promise<{
  exitCode: number | null
  stdout: string | Buffer
  stderr: string | Buffer
}>

type Job = {
  id: string
  declarationKey?: string | null
  payload?: Record<string, unknown>
}

const isLegacy = (job: Job) =>
  job.payload?.kind === 'agentTurn' &&
  job.payload.message === LEGACY_SNAPSHOT_PROMPT
const untouched = (job: Job) => isLegacy(job) || isSnapshotCommand(job.payload)

async function readSnapshotRecord(path: string): Promise<string | null> {
  try {
    return (await readFile(path, 'utf8')).trim()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function recordLegacyOwnership(
  candidates: Job[],
): Promise<string | null> {
  const recorded = await readSnapshotRecord(LEGACY_JOB_ID_FILE)
  if (recorded !== null || !candidates.length) return recorded
  // An ambiguous match stays unclaimed if one candidate disappears.
  const id = candidates.length === 1 ? candidates[0].id : ''
  await mkdir(dirname(LEGACY_JOB_ID_FILE), { recursive: true })
  try {
    await writeFile(LEGACY_JOB_ID_FILE, id, { flag: 'wx' })
    return id
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    return readSnapshotRecord(LEGACY_JOB_ID_FILE)
  }
}

/** Whether the config holds a heartbeat with a prompt (2026.9.4 wrote the snapshot prompt there). */
export async function heartbeatHasPrompt(): Promise<boolean> {
  const cfg = await openclawJson.read((c) => c).once()
  const heartbeat = cfg?.agents?.defaults?.heartbeat as
    | { prompt?: unknown }
    | undefined
  return typeof heartbeat?.prompt === 'string' && heartbeat.prompt.trim() !== ''
}

/**
 * Package-downgrade path: the older image has no snapshot script, so a job
 * still running the package's command goes back to the old prompt, in place.
 * Its schedule is kept, and so is the marker of a job the owner removed. The
 * gateway is stopped, so this edits OpenClaw's automation store directly.
 */
export async function restoreLegacySnapshotAutomation(
  effects: T.Effects,
): Promise<void> {
  await sdk.SubContainer.withTemp(
    effects,
    { imageId: 'openclaw' },
    mainMounts(),
    'snapshot-downgrade',
    async (subcontainer) => {
      await subcontainer.execFail(
        [
          'node',
          '--input-type=module',
          '-e',
          `
          import { readFileSync } from 'node:fs'
          import {
            loadCronStore, resolveCronStorePathAsync, saveCronStore,
          } from 'openclaw/plugin-sdk/cron-store-runtime'
          import {
            isOwnedSnapshotJob, isSnapshotCommand,
          } from '/opt/startos/bin/server-state-contract.ts'
          const { legacyJobId, legacy } = JSON.parse(readFileSync(0, 'utf8'))
          const path = await resolveCronStorePathAsync()
          const store = await loadCronStore(path)
          let changed = false
          for (const job of store.jobs) {
            if (!isOwnedSnapshotJob(job, legacyJobId) || !isSnapshotCommand(job.payload)) continue
            const { toolsAllow } = job.payload
            job.payload = {
              kind: 'agentTurn',
              message: legacy,
              ...(toolsAllow ? { toolsAllow } : {}),
            }
            changed = true
          }
          if (changed) await saveCronStore(path, store)
          `,
        ],
        {
          cwd: '/usr/local/lib/node_modules/openclaw',
          env: OPENCLAW_CLI_ENV,
          user: 'node',
          input: JSON.stringify({
            legacyJobId: await readSnapshotRecord(LEGACY_JOB_ID_FILE),
            legacy: LEGACY_SNAPSHOT_PROMPT,
          }),
        },
      )
    },
  )
}

export async function markSnapshotAutomation(): Promise<void> {
  await mkdir(dirname(DISMISSAL_MARKER), { recursive: true })
  await writeFile(DISMISSAL_MARKER, '')
}

export async function resetSnapshotDismissal(): Promise<void> {
  await rm(DISMISSAL_MARKER, { force: true })
}

// For a few seconds after it reports healthy, the gateway refuses writes to an
// agent whose startup inspection is still running, and says to retry.
async function cron(cli: CronCli, args: string[]) {
  for (let attempt = 0; ; attempt += 1) {
    const result = await cli(args)
    const output = `${String(result.stdout)}${String(result.stderr)}`
    if (
      result.exitCode === 0 ||
      attempt === 6 ||
      !output.includes('has not completed startup')
    )
      return {
        ok: result.exitCode === 0,
        stdout: String(result.stdout),
        output,
      }
    await new Promise((resolve) => setTimeout(resolve, 5_000))
  }
}

async function listJobs(cli: CronCli): Promise<Job[] | null> {
  const list = await cron(cli, ['list', '--json', '--all'])
  if (!list.ok) return null
  try {
    const jobs = JSON.parse(list.stdout)?.jobs
    return Array.isArray(jobs)
      ? jobs.filter((job): job is Job => typeof job?.id === 'string')
      : null
  } catch {
    return null
  }
}

async function addSnapshotJob(cli: CronCli): Promise<boolean> {
  const add = await cron(cli, [
    'add',
    '--name',
    'Server state snapshot',
    '--declaration-key',
    DECLARATION_KEY,
    '--every',
    '24h',
    '--command-argv',
    COMMAND_ARGV,
    '--no-deliver',
  ])
  if (!add.ok)
    console.warn(
      `Could not add the snapshot automation: ${add.output.trim().slice(-400)}`,
    )
  return add.ok
}

/**
 * Bring the automation in line with whether StartOS access is granted. Needs
 * the gateway: when it cannot be reached nothing changes, and the next start
 * reconciles.
 *
 * Jobs belong to the package by declaration key or recorded legacy ID.
 * Only an exact, unambiguous old prompt can establish legacy ownership.
 */
export async function reconcileSnapshotAutomation(cli: CronCli): Promise<void> {
  const jobs = await listJobs(cli)
  if (!jobs) return
  const candidates = jobs.filter((job) => !job.declarationKey && isLegacy(job))
  const legacyJobId = await recordLegacyOwnership(candidates)
  const owned = jobs.filter((job) => isOwnedSnapshotJob(job, legacyJobId))

  if (!(await hasStartOsAccess())) {
    for (const job of owned.filter(untouched)) await cron(cli, ['rm', job.id])
    await resetSnapshotDismissal()
    return
  }

  if (!owned.length) {
    if (
      candidates.length ||
      (await readSnapshotRecord(DISMISSAL_MARKER)) !== null
    )
      return
    if (await addSnapshotJob(cli)) await markSnapshotAutomation()
    return
  }

  const hasKeyedJob = owned.some((job) => !!job.declarationKey)
  for (const job of owned) {
    if (!job.declarationKey && hasKeyedJob) {
      if (untouched(job)) await cron(cli, ['rm', job.id])
    } else if (isLegacy(job)) {
      await cron(cli, [
        'edit',
        job.id,
        '--command-argv',
        COMMAND_ARGV,
        '--no-idle-only',
      ])
    }
  }
  await markSnapshotAutomation()
}
