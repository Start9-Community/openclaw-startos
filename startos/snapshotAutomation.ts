import { T } from '@start9labs/start-sdk'
import { access, mkdir, rm, writeFile } from 'fs/promises'
import { dirname } from 'path'
import { openclawJson } from './fileModels/openclaw.json'
import { sdk } from './sdk'
import { hasStartOsAccess, SERVER_STATE_COMMAND } from './serverState'
import { mainMounts, OPENCLAW_CLI_ENV } from './utils'

// The daily automation that refreshes the server snapshot. Its payload is a
// command, the same script the package runs at each start, so it spends no
// model turn and needs no AI provider. It exists only while the owner has
// granted StartOS access. An automation the owner has edited is theirs and is
// left alone.

// Present once the automation exists, so one the owner later removes stays
// removed. Cleared when access goes, so granting it again adds the job back.
const MARKER = sdk.volumes.main.subpath('.startos/snapshot-automation')

// Makes a repeated add update the one job instead of creating another.
const DECLARATION_KEY = 'startos:server-state-snapshot'

const COMMAND_ARGV = JSON.stringify(SERVER_STATE_COMMAND)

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
  payload?: { kind?: unknown; message?: unknown; argv?: unknown }
}

const isLegacy = (job: Job) => job.payload?.message === LEGACY_SNAPSHOT_PROMPT
const isCommand = (job: Job) =>
  job.payload?.kind === 'command' &&
  JSON.stringify(job.payload.argv) === COMMAND_ARGV
/** Still as the package wrote it: the old prompt, or the snapshot command. */
const untouched = (job: Job) => isLegacy(job) || isCommand(job)

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  )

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
          const { key, argv, legacy } = JSON.parse(readFileSync(0, 'utf8'))
          const path = await resolveCronStorePathAsync()
          const store = await loadCronStore(path)
          let changed = false
          for (const job of store.jobs) {
            if (job.declarationKey && job.declarationKey !== key) continue
            if (job.payload?.kind !== 'command') continue
            if (JSON.stringify(job.payload.argv) !== argv) continue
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
            key: DECLARATION_KEY,
            argv: COMMAND_ARGV,
            legacy: LEGACY_SNAPSHOT_PROMPT,
          }),
        },
      )
    },
  )
}

export async function markSnapshotAutomation(): Promise<void> {
  await mkdir(dirname(MARKER), { recursive: true })
  await writeFile(MARKER, '')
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
 * The package's own job is one carrying its declaration key or, for the job
 * doctor made of the old heartbeat (which has no key), one still exactly as
 * the package wrote it. Either is the package's to change or remove only
 * while it is untouched; never match a job by name, which upstream chooses.
 */
export async function reconcileSnapshotAutomation(cli: CronCli): Promise<void> {
  const jobs = await listJobs(cli)
  if (!jobs) return
  const keyed = jobs.filter((job) => job.declarationKey === DECLARATION_KEY)
  const converted = jobs.filter((job) => !job.declarationKey && untouched(job))

  if (!(await hasStartOsAccess())) {
    for (const job of [...keyed.filter(untouched), ...converted])
      await cron(cli, ['rm', job.id])
    await rm(MARKER, { force: true })
    return
  }

  const existing = keyed.length ? keyed : converted
  // An agent turn from an earlier release becomes the command, in place: the
  // schedule the owner set stays.
  for (const job of existing)
    if (isLegacy(job))
      await cron(cli, [
        'edit',
        job.id,
        '--command-argv',
        COMMAND_ARGV,
        '--no-idle-only',
      ])
  if (keyed.length) for (const job of converted) await cron(cli, ['rm', job.id])
  if (existing.length) return markSnapshotAutomation()
  if (await exists(MARKER)) return
  if (await addSnapshotJob(cli)) await markSnapshotAutomation()
}
