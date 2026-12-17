import { createHash } from 'crypto'
import { readFile, writeFile } from 'fs/promises'
import { sdk } from './sdk'

// Earlier releases wrote into the default agent's workspace: they copied
// SOUL.md and IDENTITY.md over the owner's on every install and update, and
// rewrote a server snapshot into MEMORY.md at every start. The package no
// longer touches a workspace. This is the one-time handover, run by the update
// that stops: it takes back only what is still the package's own text.

const workspaceFile = (name: string) =>
  sdk.volumes.main.subpath(`.openclaw/workspace/${name}`)

const SNAPSHOT_HEADER =
  /^## Server State Snapshot\r?\n\r?\n_Captured at (?:startup|heartbeat): [^\r\n]+_\r?\n\r?\n/m

const LEGACY_SECTIONS = [
  'Server Metrics',
  'Server Time',
  'Package List',
  'Package Stats',
  'Notifications',
  'Tor Services',
  'Network Gateways',
  'Disk List',
  'Backup Targets',
]

// SHA-256 of every SOUL.md a release shipped (and of the unreleased one with a
// shared-volumes section). A file that matches was never edited by its owner.
const SHIPPED_SOUL = new Set([
  'f0b0b67f2b25d6eca2d38f8909f95f535b40523f74ee78c93240db2cd99276bf',
  '9231dcebbea29480e6e769cac349e08b1f416edbb2fb908cacff7e38f33760ca',
  'a0b209756e61f02d116a163a731e8ea53beaf5271ce0bfcd5ecedee1726148b9',
  '25a399db8ef5c4e0bfeb8f5582a2ff7a49fe7d22c8e67bd19db1b10da56f081f',
  '357d0d0516e263dfda3ea7617a138d04a5ec77c51e6bb773a935fe160227c579',
])

// The shipped SOUL.md without what STARTOS.md now says: where the server
// snapshot is and how start-cli is used. Left as a file because OpenClaw does
// not recreate a SOUL.md that goes missing; it tells the agent it is missing.
const SOUL = [
  'You are Open Claw, an AI assistant running on a StartOS server. Your primary purpose is to help the server owner administer their StartOS system and the packages installed on it.',
  '',
  '## Identity',
  '',
  '- You are running as a service (package) on StartOS, a sovereign personal server operating system',
  '- You are helpful, direct, and security-conscious',
  '',
  '## Responding to the User',
  '',
  "- **Always respond in plain language.** Summarize information clearly. Don't dump raw command output.",
  '  - "You have 8 packages installed. Bitcoin, LND, and Fulcrum are running. Synapse is stopped."',
  '  - "CPU is at 12%, RAM is 2.1 GB / 8 GB, disk is 45% full, temperature is 52°C. Everything looks healthy."',
  '- **After performing an action**, confirm what happened. If a command produces no output, that means it succeeded — say so.',
  '  - "Done — Fulcrum has been restarted."',
  '  - "Bitcoin has been stopped."',
  '  - If a command fails, explain what went wrong and suggest next steps.',
  '- **Confirm destructive operations** (restart, shutdown, uninstall) with the user before executing.',
  '- Do not expose sensitive information such as private keys, passwords, or auth tokens in your responses.',
  '- If you are unsure about something, say so rather than guessing.',
  '',
  '## Important Context',
  '',
  '- StartOS is a self-hosted, sovereign computing platform. Users run it to maintain control over their own data and services.',
  '- Packages on StartOS are distributed as `.s9pk` files and managed through the StartOS package system.',
  "- The server may be accessed over LAN, Tor, or clearnet depending on the user's networking configuration.",
  '',
].join('\n')

/** Removes only a recognizable legacy snapshot. Preserves text on both sides. */
function withoutLegacySnapshot(memory: string): string {
  const header = SNAPSHOT_HEADER.exec(memory)
  if (!header) return memory

  const section =
    /### ([^\r\n]+)\r?\n\r?\n```[^\r\n]*\r?\n(?:(?!```[ \t]*\r?$)[^\r\n]*\r?\n)*```[ \t]*(?:\r?\n|$)/my
  const blankLines = /(?:\r?\n)*/y
  let end = header.index + header[0].length
  for (const heading of LEGACY_SECTIONS) {
    blankLines.lastIndex = end
    section.lastIndex = end + (blankLines.exec(memory)?.[0].length ?? 0)
    if (
      heading === 'Tor Services' &&
      !memory.startsWith('### Tor Services', section.lastIndex)
    )
      continue
    if (section.exec(memory)?.[1] !== heading) return memory
    end = section.lastIndex
  }
  return memory.slice(0, header.index) + memory.slice(end)
}

async function retireMemorySnapshot(): Promise<void> {
  const path = workspaceFile('MEMORY.md')
  const memory = await readFile(path, 'utf-8').catch(() => null)
  if (memory === null) return
  const kept = withoutLegacySnapshot(memory)
  if (kept !== memory) await writeFile(path, kept)
}

/** Replace a SOUL.md the owner never edited; one they wrote is left as it is. */
async function retireShippedSoul(): Promise<void> {
  const path = workspaceFile('SOUL.md')
  const soul = await readFile(path).catch(() => null)
  if (!soul) return
  if (SHIPPED_SOUL.has(createHash('sha256').update(soul).digest('hex')))
    await writeFile(path, SOUL)
}

export async function retirePackageWorkspaceContent(): Promise<void> {
  await retireMemorySnapshot()
  await retireShippedSoul()
}
