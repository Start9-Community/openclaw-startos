import { SubContainer } from '@start9labs/start-sdk'
import { access, rm, writeFile } from 'fs/promises'
import { manifest } from './manifest'
import { sdk } from './sdk'

// The server snapshot the agent reads on demand. A file of the package's own,
// not part of any workspace and not injected into a prompt; STARTOS.md tells
// the agent where it is. It exists only while the owner has granted StartOS
// access: without that every command below fails, and a file of errors is
// worse than no file.
export const SERVER_STATE_PATH = '/data/.startos/server-state.md'
const SERVER_STATE_SUBPATH = '.startos/server-state.md'

// start-cli keeps its identity key next to its config (<HOME>/.startos), and
// Login to StartOS runs it with HOME=/data. `developer.key.pem` and the
// `.cookies.json` pair are the names before start-cli 1.1.0.
export const START_CLI_AUTH_FILES = [
  'id.key.pem',
  'developer.key.pem',
  '.cookies.json',
  '.cookies.json.tmp',
]

const exists = (subpath: string) =>
  access(sdk.volumes.main.subpath(subpath)).then(
    () => true,
    () => false,
  )

/** Whether Login to StartOS has been run and not revoked: start-cli holds a key. */
export async function hasStartOsAccess(): Promise<boolean> {
  for (const file of START_CLI_AUTH_FILES.slice(0, 3))
    if (await exists(`.startos/${file}`)) return true
  return false
}

const SECTIONS: [string, string[]][] = [
  ['Server Metrics', ['start-cli', 'server', 'metrics']],
  ['Server Time', ['start-cli', 'server', 'time']],
  ['Package List', ['start-cli', 'package', 'list']],
  ['Package Stats', ['start-cli', 'package', 'stats']],
  ['Notifications', ['start-cli', 'notification', 'list']],
  ['Network Gateways', ['start-cli', 'net', 'gateway', 'list']],
  [
    'Disk List',
    ['start-cli', 'db', 'dump', '--format', 'json', '--include', '/disks'],
  ],
  ['Backup Targets', ['start-cli', 'backup', 'target', 'list']],
]

/**
 * Write the snapshot from a container that has `/data` and the server's root
 * CA. A command that fails leaves its error in its own section, so a server
 * that stopped accepting the key shows as that and not as an empty file.
 */
export async function writeServerState(
  subcontainer: SubContainer<typeof manifest>,
): Promise<void> {
  const sections: string[] = []
  for (const [label, [command, ...args]] of SECTIONS) {
    const result = await subcontainer.exec([command, ...args], {
      user: 'node',
      env: { HOME: '/data' },
    })
    const output =
      result.exitCode === 0
        ? String(result.stdout).trim() || '_No output_'
        : `_Command failed (exit ${result.exitCode}): ${String(result.stderr).trim()}_`
    sections.push(`## ${label}\n\n\`\`\`\n${output}\n\`\`\``)
  }
  await writeFile(
    sdk.volumes.main.subpath(SERVER_STATE_SUBPATH),
    `# Server State Snapshot\n\n_Captured at startup: ${new Date().toISOString()}_\n\n${sections.join('\n\n')}\n`,
  )
  // Written here as root; the agent refreshes it as `node`.
  await subcontainer.exec(['chown', 'node:node', SERVER_STATE_PATH], {
    user: 'root',
  })
}

export async function removeServerState(): Promise<void> {
  await rm(sdk.volumes.main.subpath(SERVER_STATE_SUBPATH), { force: true })
}
