import { access, mkdir, rm, writeFile } from 'fs/promises'
import { dirname } from 'path'
import { defaultAgentId } from './fileModels/authProfiles.json'
import { openclawJson } from './fileModels/openclaw.json'
import { sdk } from './sdk'
import { hasStartOsAccess, SERVER_STATE_PATH } from './serverState'

// The daily automation in which the agent refreshes the volatile sections of
// the server snapshot. It exists only while the owner has granted StartOS
// access: without that it would spend an agent turn a day on commands that
// fail. An automation the owner has edited is theirs and is left alone.

// Present once the automation exists, so one the owner later removes stays
// removed. Cleared when access goes, so granting it again adds the job back.
const MARKER = sdk.volumes.main.subpath('.startos/snapshot-automation')

// Makes a repeated add update the one job instead of creating another.
const DECLARATION_KEY = 'startos:server-state-snapshot'

export const SNAPSHOT_PROMPT = `Refresh the 3 most dynamic sections of the server snapshot in ${SERVER_STATE_PATH}. Run these commands, then replace **only** the corresponding sections. Preserve every other section of the file.

1. \`start-cli server metrics\` — update \`## Server Metrics\`
2. \`start-cli package list\` — update \`## Package List\`
3. \`start-cli notification list\` — update \`## Notifications\`

Add or update a second timestamp line, below the first, reading \`_Refreshed: <current timestamp>_\`.

If the file does not exist, or \`start-cli\` reports that it is not logged in, change nothing. When done, reply NO_REPLY.`

// What the package's automation said while the snapshot lived in MEMORY.md,
// and, before OpenClaw 2026.11, what its heartbeat said: doctor carried that
// prompt over byte for byte into the automation it made of the heartbeat.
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
  payload?: { message?: unknown }
}

const normalize = (text: unknown) =>
  typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : ''
const LEGACY = normalize(LEGACY_SNAPSHOT_PROMPT)
const CURRENT = normalize(SNAPSHOT_PROMPT)
const message = (job: Job) => normalize(job.payload?.message)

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

/** Package-downgrade path: lets the older package put its own prompt back. */
export async function forgetSnapshotAutomation(): Promise<void> {
  await rm(MARKER, { force: true })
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
    '--agent',
    defaultAgentId,
    '--every',
    '24h',
    '--message',
    SNAPSHOT_PROMPT,
    '--no-skip-if-scratch-empty',
    '--no-deliver',
    '--idle-only',
  ])
  // Refused until an AI provider is configured; the next start retries.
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
 * doctor made of the old heartbeat (which has no key), one whose prompt is
 * word for word the package's. Either is the package's to change only while
 * its prompt is still one the package wrote; never match a job by name, which
 * upstream chooses.
 */
export async function reconcileSnapshotAutomation(cli: CronCli): Promise<void> {
  const jobs = await listJobs(cli)
  if (!jobs) return
  const keyed = jobs.filter((job) => job.declarationKey === DECLARATION_KEY)
  const converted = jobs.filter(
    (job) => !job.declarationKey && [LEGACY, CURRENT].includes(message(job)),
  )

  if (!(await hasStartOsAccess())) {
    const untouched = [
      ...keyed.filter((job) => [LEGACY, CURRENT].includes(message(job))),
      ...converted,
    ]
    for (const job of untouched) await cron(cli, ['rm', job.id])
    await rm(MARKER, { force: true })
    return
  }

  if (keyed.length) {
    if (keyed.some((job) => message(job) === LEGACY)) await addSnapshotJob(cli)
    // Both kinds exist only after a downgrade and update; one refresh is enough.
    for (const job of converted) await cron(cli, ['rm', job.id])
    return markSnapshotAutomation()
  }
  // Point a job still carrying the MEMORY.md prompt at the snapshot file.
  for (const job of converted)
    if (message(job) === LEGACY)
      await cron(cli, ['edit', job.id, '--message', SNAPSHOT_PROMPT])
  if (converted.length) return markSnapshotAutomation()
  if (await exists(MARKER)) return
  if (await addSnapshotJob(cli)) await markSnapshotAutomation()
}
