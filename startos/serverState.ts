import { SubContainer } from '@start9labs/start-sdk'
import { access, rm } from 'fs/promises'
import { manifest } from './manifest'
import { sdk } from './sdk'

// The server snapshot the agent reads on demand. A file of the package's own,
// not part of any workspace and not injected into a prompt; STARTOS.md tells
// the agent where it is. It exists only while the owner has granted StartOS
// access: without that every start-cli command fails, and a file of errors is
// worse than no file.
const SERVER_STATE_SUBPATH = '.startos/server-state.md'

// The one writer of that file, a script in the image (bin/server-state.mjs).
// The package runs it at each start and after Login to StartOS; the daily
// automation runs the same argv as a command, with no model turn.
export const SERVER_STATE_COMMAND = [
  'node',
  '/opt/startos/bin/server-state.mjs',
]

// start-cli keeps its identity key next to its config (<HOME>/.startos), and
// Login to StartOS runs it with HOME=/data. `developer.key.pem` and the
// `.cookies.json` pair are the names before start-cli 1.1.0. The script holds
// the same list.
const AUTH_FILES = ['id.key.pem', 'developer.key.pem', '.cookies.json']
export const START_CLI_AUTH_FILES = [...AUTH_FILES, '.cookies.json.tmp']

const exists = (subpath: string) =>
  access(sdk.volumes.main.subpath(subpath)).then(
    () => true,
    () => false,
  )

/** Whether Login to StartOS has been run and not revoked: start-cli holds a key. */
export async function hasStartOsAccess(): Promise<boolean> {
  for (const file of AUTH_FILES)
    if (await exists(`.startos/${file}`)) return true
  return false
}

/**
 * Write the snapshot from a container that has `/data` and the server's root
 * CA. Runs as the gateway's user, which owns the file's directory.
 */
export async function writeServerState(
  subcontainer: SubContainer<typeof manifest>,
): Promise<void> {
  await subcontainer.execFail(SERVER_STATE_COMMAND, {
    user: 'node',
    env: { HOME: '/data' },
  })
}

export async function removeServerState(): Promise<void> {
  await rm(sdk.volumes.main.subpath(SERVER_STATE_SUBPATH), { force: true })
}
