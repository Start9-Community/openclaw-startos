// Writes the server snapshot the agent reads on demand, a file of the
// package's own: /data/.startos/server-state.md. The package runs this at
// every start and after Login to StartOS, and the "Server state snapshot"
// automation runs it daily as a command, so a refresh costs no model turn.
//
// It runs as the gateway's user and writes nothing unless start-cli holds a
// key, which is to say Login to StartOS was run and not revoked. A command
// that fails leaves its error in its own section, so a server that stopped
// accepting the key shows as that and not as an empty file.
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'

// start-cli keeps its config and key under <HOME>/.startos.
const HOME = '/data'
const TARGET = `${HOME}/.startos/server-state.md`

// Keep in step with AUTH_FILES in startos/serverState.ts.
const KEYS = ['id.key.pem', 'developer.key.pem', '.cookies.json']
const hasAccess = () =>
  KEYS.some((file) => existsSync(`${HOME}/.startos/${file}`))

const SECTIONS = [
  ['Server Metrics', ['server', 'metrics']],
  ['Server Time', ['server', 'time']],
  ['Package List', ['package', 'list']],
  ['Package Stats', ['package', 'stats']],
  ['Notifications', ['notification', 'list']],
  ['Network Gateways', ['net', 'gateway', 'list']],
  // Only the /disks subtree of the public database, not the rest of it.
  ['Disk List', ['db', 'dump', '--format', 'json', '--include', '/disks']],
  ['Backup Targets', ['backup', 'target', 'list']],
]

if (!hasAccess()) {
  console.log('StartOS access is not granted; no snapshot written.')
  process.exit(0)
}

const sections = SECTIONS.map(([label, args]) => {
  const result = spawnSync('start-cli', args, {
    encoding: 'utf8',
    env: { ...process.env, HOME },
    maxBuffer: 16 * 1024 * 1024,
    timeout: 60_000,
  })
  const failure = result.error
    ? (result.error.code ?? result.error.message)
    : `exit ${result.status}`
  const detail = String(result.stderr ?? '').trim()
  const output =
    result.status === 0
      ? result.stdout.trim() || '_No output_'
      : `_Command failed (${failure})${detail ? `: ${detail}` : ''}_`
  return `## ${label}\n\n\`\`\`\n${output}\n\`\`\``
})

// Published by rename, so a reader never sees half a file, and only while the
// key is still there: access can be revoked while the commands run.
const dir = mkdtempSync(join(dirname(TARGET), '.snapshot-'))
try {
  const temp = join(dir, 'snapshot')
  writeFileSync(
    temp,
    `# Server State Snapshot\n\n_Captured at: ${new Date().toISOString()}_\n\n${sections.join('\n\n')}\n`,
    { mode: 0o600 },
  )
  if (hasAccess()) {
    renameSync(temp, TARGET)
    if (!hasAccess()) rmSync(TARGET, { force: true })
  }
} finally {
  rmSync(dir, { force: true, recursive: true })
}
console.log(`Server snapshot written to ${TARGET}`)
