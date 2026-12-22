export const START_CLI_HOME = '/data'
export const START_CLI_DIR = '.startos'
export const AUTH_FILES = ['id.key.pem', 'developer.key.pem', '.cookies.json']
export const SERVER_STATE_SUBPATH = `${START_CLI_DIR}/server-state.md`

export const SERVER_STATE_COMMAND = [
  'node',
  '/opt/startos/bin/server-state.mjs',
]
export const COMMAND_ARGV = JSON.stringify(SERVER_STATE_COMMAND)
export const DECLARATION_KEY = 'startos:server-state-snapshot'

export function isOwnedSnapshotJob(
  job: { id: string; declarationKey?: string | null },
  legacyJobId: string | null,
): boolean {
  return job.declarationKey
    ? job.declarationKey === DECLARATION_KEY
    : !!legacyJobId && job.id === legacyJobId
}

export function isSnapshotCommand(
  payload: Record<string, unknown> | undefined,
): boolean {
  return (
    payload?.kind === 'command' &&
    JSON.stringify(payload.argv) === COMMAND_ARGV &&
    Object.keys(payload).every(
      (key) =>
        key === 'kind' ||
        key === 'argv' ||
        key === 'toolsAllow' ||
        payload[key] == null,
    )
  )
}
