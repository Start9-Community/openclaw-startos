import { SubContainer } from '@start9labs/start-sdk'
import { access, mkdir, writeFile } from 'fs/promises'
import { dirname } from 'path'
import { defaultAgentId } from './fileModels/authProfiles.json'
import { openclawJson } from './fileModels/openclaw.json'
import { manifest } from './manifest'
import { sdk } from './sdk'
import { OPENCLAW_CLI_ENV, SNAPSHOT_PROMPT } from './utils'

// The daily automation in which the agent refreshes MEMORY.md's server
// snapshot. OpenClaw 2026.11 retired heartbeat config: doctor turns a heartbeat
// into an automation and carries its prompt over. The update migration marks
// that case; any other install gets the automation added here.

// Present once the automation exists, so one the user later removes stays removed.
const MARKER = sdk.volumes.main.subpath('.startos/snapshot-automation')

// Makes a repeated add update the one job instead of creating another.
const DECLARATION_KEY = 'startos:server-state-snapshot'

/** Whether the config holds a heartbeat with a prompt (2026.9.4 wrote the snapshot prompt there). */
export async function heartbeatHasPrompt(): Promise<boolean> {
  const cfg = await openclawJson.read((c) => c).once()
  const heartbeat = cfg?.agents?.defaults?.heartbeat as
    | { prompt?: unknown }
    | undefined
  return typeof heartbeat?.prompt === 'string' && heartbeat.prompt.trim() !== ''
}

export async function markSnapshotAutomation(): Promise<void> {
  await mkdir(dirname(MARKER), { recursive: true })
  await writeFile(MARKER, '')
}

export async function ensureSnapshotAutomation(
  subcontainer: SubContainer<typeof manifest>,
): Promise<null> {
  if (
    await access(MARKER).then(
      () => true,
      () => false,
    )
  )
    return null

  const add = await subcontainer.exec(
    [
      'openclaw',
      'cron',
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
    ],
    { user: 'node', env: OPENCLAW_CLI_ENV },
  )
  // Refused until an AI provider is configured. No marker, so the next start retries.
  if (add.exitCode !== 0) {
    console.warn(
      `Could not add the snapshot automation: ${String(add.stderr || add.stdout).trim()}`,
    )
    return null
  }

  await markSnapshotAutomation()
  return null
}
