import { SubContainer } from '@start9labs/start-sdk'
import { access, rm } from 'fs/promises'
import {
  AUTH_FILES,
  SERVER_STATE_COMMAND,
  SERVER_STATE_SUBPATH,
  START_CLI_DIR,
  START_CLI_HOME,
} from '../bin/server-state-contract'
import { manifest } from './manifest'
import { sdk } from './sdk'

/** Files removed on revoke, including the legacy cookie staging file. */
export const START_CLI_AUTH_PATHS = [...AUTH_FILES, '.cookies.json.tmp'].map(
  (file) => `${START_CLI_HOME}/${START_CLI_DIR}/${file}`,
)

const exists = (subpath: string) =>
  access(sdk.volumes.main.subpath(subpath)).then(
    () => true,
    () => false,
  )

/** Whether Login to StartOS has been run and not revoked: start-cli holds a key. */
export async function hasStartOsAccess(): Promise<boolean> {
  for (const file of AUTH_FILES)
    if (await exists(`${START_CLI_DIR}/${file}`)) return true
  return false
}

/**
 * Requires a container with `/data` and the server's root CA.
 * Publishes as the gateway user only while local credentials exist.
 */
export async function writeServerState(
  subcontainer: SubContainer<typeof manifest>,
): Promise<void> {
  await subcontainer.execFail(SERVER_STATE_COMMAND, {
    user: 'node',
    env: { HOME: START_CLI_HOME },
    timeout: 9 * 60_000,
  })
}

export async function removeServerState(): Promise<void> {
  await rm(sdk.volumes.main.subpath(SERVER_STATE_SUBPATH), { force: true })
}
