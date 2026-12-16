import { SubContainer, T } from '@start9labs/start-sdk'
import { manifest } from './manifest'
import { sdk } from './sdk'

// Where the agent finds the folders its owner shares with it, one per granted
// shared volume, by name. The same path the other StartOS packages mount a
// granted volume at, so a path means the same thing in each of them and the
// agent can hand one to another service. Not under /data: the `chown` oneshot hands all of
// `main` to `node` on every start, which must never reach files the owner
// shares with other services, and a mountpoint left behind on a package
// volume would take the agent's writes whenever its volume is offline.
export const SHARED_ROOT = '/mnt/volumes'
export const sharedPath = (name: string) => `${SHARED_ROOT}/${name}`

export type SharedMounts = {
  mounted: T.GrantedSharedVolume[]
  unavailable: T.GrantedSharedVolume[]
}

/**
 * Mount every granted shared volume into the gateway's container. The grants
 * are read with `.const()`: granting or revoking one, changing its access or
 * name, or its source coming or going re-runs `main`, which is where the
 * mounts are made. A volume whose drive or share is offline is reported, not
 * fatal; a refused or invalid mount still throws.
 */
export async function mountSharedVolumes(
  effects: T.Effects,
  subcontainer: SubContainer<typeof manifest>,
): Promise<SharedMounts> {
  const granted = await sdk.getSharedVolumes(effects).const()
  const shared: SharedMounts = { mounted: [], unavailable: [] }
  for (const volume of [...granted].sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const outcome = await subcontainer.tryMountSharedVolume({
      id: volume.id,
      mountpoint: sharedPath(volume.name),
      readonly: volume.readonly,
    })
    shared[outcome.kind === 'mounted' ? 'mounted' : 'unavailable'].push(volume)
  }
  return shared
}

/**
 * The subsection of MEMORY.md's server snapshot that tells the agent which
 * folders it has this start. Written for the agent, so not translated.
 */
export function sharedVolumesSection({ mounted, unavailable }: SharedMounts) {
  const lines = [
    ...mounted.map(
      (v) =>
        `- \`${sharedPath(v.name)}\` — ${v.readonly ? 'read-only' : 'read/write'}`,
    ),
    ...unavailable.map(
      (v) =>
        `- \`${v.name}\` — granted, but its drive or network share is not available right now`,
    ),
  ]
  return (
    '### Shared Volumes\n\n' +
    (lines.length
      ? `Folders the server owner shares with you. They are the owner's files, and other services may use them too.\n\n${lines.join('\n')}`
      : '_None granted. The server owner can share a folder with you under System → Shared Volumes in StartOS._')
  )
}
