import { T } from '@start9labs/start-sdk'
import { simplexJson } from './fileModels/simplex.json'
import { openclawJson } from './fileModels/openclaw.json'
import { mainMounts } from './utils'
import {
  bridgeAddress,
  BridgeProxyRoute,
  bridgeRoute,
  GatedBridge,
  withBridgeKey,
} from './bridgeProxy'

// Optional SimpleX Websocket Bridge integration: the dependency's file-exchange
// mounts and its control WebSocket, dialed through the bridge proxy. The
// plugin/channel config lives in configureSimplex.ts.

export const SIMPLEX_BRIDGE_ID = 'simplex-websocket-bridge'

// The bridge's file-exchange dirs as mounted here; the plugin is pointed at these.
export const INBOUND_MOUNTPOINT = '/media/simplex/files'
export const OUTBOUND_MOUNTPOINT = '/media/simplex/outbound'
// The outbound dir as the bridge's own container sees it.
export const BRIDGE_OUTBOUND_DIR = '/data/.simplex/outbound'

// Interface `ws` on host `main`; publishes its key from bridge 7.0.2:3.
const BRIDGE: GatedBridge = {
  packageId: SIMPLEX_BRIDGE_ID,
  hostId: 'main',
  port: 5225,
  publicMountpoint: '/media/simplex/public',
}
/** Where the plugin finds the bridge: the proxy's loopback listener. */
export const SIMPLEX_WS_URL = `ws://127.0.0.1:${BRIDGE.port}`

/** `startos.internal:<port>` now, or null if the bridge isn't installed. For actions. */
export function bridgeAddressOnce(effects: T.Effects): Promise<string | null> {
  return bridgeAddress(effects, BRIDGE).once()
}

function enabledOnce(): Promise<boolean> {
  return simplexJson
    .read((c) => c)
    .once()
    .then((s) => !!s?.enabled)
}

/** The proxy route to the bridge while the channel is on. */
export async function simplexProxyRoute(
  effects: T.Effects,
): Promise<BridgeProxyRoute | undefined> {
  if (!(await enabledOnce())) return undefined
  return bridgeRoute(effects, BRIDGE)
}

/**
 * Migration step: releases before 2026.11.10 pointed the channel at the bridge
 * address, with the `allowUnsafeRemoteWs` a plaintext remote URL needs. Point
 * it at the proxy. A merge cannot drop a key, hence the rewrite.
 */
export async function moveSimplexToProxy(effects: T.Effects): Promise<void> {
  const cfg = await openclawJson.read((c) => c).once()
  const channel = cfg?.channels?.['openclaw-simplex']
  if (!cfg || !channel?.connection) return
  const { allowUnsafeRemoteWs, ...connection } = channel.connection
  await openclawJson.write(effects, {
    ...cfg,
    channels: {
      ...cfg.channels,
      'openclaw-simplex': {
        ...channel,
        connection: { ...connection, wsUrl: SIMPLEX_WS_URL },
      },
    },
  })
}

/**
 * Append the bridge's mounts when enabled. Read once: mounts are computed at
 * start, so toggling takes effect on the next start.
 */
export async function withSimplexMounts(
  effects: T.Effects,
  mounts: ReturnType<typeof mainMounts>,
): Promise<ReturnType<typeof mainMounts>> {
  if (!(await enabledOnce())) return mounts

  return withBridgeKey(
    mounts
      .mountDependency({
        dependencyId: SIMPLEX_BRIDGE_ID,
        volumeId: 'main',
        subpath: '.simplex/files',
        mountpoint: INBOUND_MOUNTPOINT,
        readonly: true,
      })
      .mountDependency({
        dependencyId: SIMPLEX_BRIDGE_ID,
        volumeId: 'main',
        subpath: '.simplex/outbound',
        mountpoint: OUTBOUND_MOUNTPOINT,
        readonly: false,
      }),
    BRIDGE,
  )
}
