import { T } from '@start9labs/start-sdk'
import { sdk } from './sdk'
import { i18n } from './i18n'
import { mainMounts } from './utils'

// Loopback reverse proxy for bridge services whose binding is gated with
// `addSsl.auth`. Since StartOS 0.4.1 the gate challenges the bridge address
// too, and OpenClaw's channel clients take only a URL, so the daemon in
// assets/bridge-proxy adds `Authorization: Bearer <key>` for them. The key is
// the one the bridge publishes on its `public` volume.

export const BRIDGE_PROXY_ID = 'bridge-proxy' as const

type Mounts = ReturnType<typeof mainMounts>

/** A dependency whose gated binding a channel reaches through the proxy. */
export type GatedBridge = {
  packageId: string
  hostId: string
  /** The binding's internal port; the proxy listens on the same number. */
  port: number
  /** Where the bridge's `public` volume is mounted in our container. */
  publicMountpoint: string
}

export type BridgeProxyRoute = {
  /** Loopback port the channel dials. */
  listen: number
  /** The dependency's bridge address, `startos.internal:<port>`. */
  target: string
  /** The dependency's `credentials.json`, mounted read-only into the container. */
  credentialsFile: string
}

/** The bridge's binding over the LXC bridge (`startos.internal:<port>`), watchable. */
export function bridgeAddress(effects: T.Effects, bridge: GatedBridge) {
  return sdk.host.getBridgeAddress(effects, {
    packageId: bridge.packageId,
    hostId: bridge.hostId,
    internalPort: bridge.port,
    ssl: false,
  })
}

/**
 * The proxy route to a bridge, or undefined while it isn't installed. The
 * address is a `const`: it only moves when the bridge is reinstalled, which
 * also replaces the volumes behind our mounts, so the restart is wanted.
 */
export async function bridgeRoute(
  effects: T.Effects,
  bridge: GatedBridge,
): Promise<BridgeProxyRoute | undefined> {
  const target = await bridgeAddress(effects, bridge).const()
  if (!target) return undefined
  return {
    listen: bridge.port,
    target,
    credentialsFile: `${bridge.publicMountpoint}/credentials.json`,
  }
}

/** Mount the bridge's `public` volume read-only, for the proxy to read the key. */
export function withBridgeKey(mounts: Mounts, bridge: GatedBridge): Mounts {
  return mounts.mountDependency({
    dependencyId: bridge.packageId,
    volumeId: 'public',
    subpath: null,
    mountpoint: bridge.publicMountpoint,
    readonly: true,
  })
}

const ASSETS_MOUNTPOINT = '/opt/bridge-proxy'

/** Mount the proxy script. Only needed while a route exists. */
export function withBridgeProxyAssets(mounts: Mounts): Mounts {
  return mounts.mountAssets({
    subpath: 'bridge-proxy',
    mountpoint: ASSETS_MOUNTPOINT,
  })
}

/**
 * One process serving every route. Runs as the container's default user, not
 * `node`, so it can read each `credentials.json` whatever its owner.
 */
export function bridgeProxyExec(routes: BridgeProxyRoute[]) {
  return {
    command: ['node', `${ASSETS_MOUNTPOINT}/bridge-proxy.mjs`] as [
      string,
      ...string[],
    ],
    env: { BRIDGE_PROXY_ROUTES: JSON.stringify(routes) },
  }
}

/** Ready once every route's loopback port is listening. */
export async function bridgeProxyReady(
  effects: T.Effects,
  routes: BridgeProxyRoute[],
) {
  for (const route of routes) {
    const result = await sdk.healthCheck.checkPortListening(
      effects,
      route.listen,
      {
        successMessage: i18n('Bridge proxy is ready'),
        errorMessage: i18n('Bridge proxy is not ready'),
      },
    )
    if (result.result !== 'success') return result
  }
  return {
    result: 'success' as const,
    message: i18n('Bridge proxy is ready'),
  }
}
