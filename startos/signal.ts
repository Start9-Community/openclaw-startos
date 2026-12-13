import { T } from '@start9labs/start-sdk'
import { signalJson } from './fileModels/signal.json'
import { openclawJson } from './fileModels/openclaw.json'
import { mainMounts } from './utils'
import {
  bridgeAddress,
  BridgeProxyRoute,
  bridgeRoute,
  GatedBridge,
  withBridgeKey,
} from './bridgeProxy'

// Optional Signal Messenger Bridge integration. The bridge serves
// signal-cli-rest-api, which OpenClaw's `container` transport speaks; it is
// dialed through the bridge proxy. The plugin/channel config lives in
// configureSignal.ts.

export const SIGNAL_BRIDGE_ID = 'signal-messenger-bridge'

// Interface `api` on host `main`; publishes its key from bridge 0.101:1.
const BRIDGE: GatedBridge = {
  packageId: SIGNAL_BRIDGE_ID,
  hostId: 'main',
  port: 8080,
  publicMountpoint: '/media/signal/public',
}
/** OpenClaw's Signal transport: the proxy's loopback listener. */
export const SIGNAL_TRANSPORT = {
  kind: 'container',
  url: `http://127.0.0.1:${BRIDGE.port}`,
} as const

/** `startos.internal:<port>` now, or null if the bridge isn't installed. For actions. */
export function signalBridgeAddressOnce(
  effects: T.Effects,
): Promise<string | null> {
  return bridgeAddress(effects, BRIDGE).once()
}

function enabledOnce(): Promise<boolean> {
  return signalJson
    .read((c) => c)
    .once()
    .then((s) => !!s?.enabled)
}

/** The proxy route to the bridge while the channel is on. */
export async function signalProxyRoute(
  effects: T.Effects,
): Promise<BridgeProxyRoute | undefined> {
  if (!(await enabledOnce())) return undefined
  return bridgeRoute(effects, BRIDGE)
}

/** Append the bridge's key mount when enabled; takes effect on the next start. */
export async function withSignalMounts(
  effects: T.Effects,
  mounts: ReturnType<typeof mainMounts>,
): Promise<ReturnType<typeof mainMounts>> {
  return (await enabledOnce()) ? withBridgeKey(mounts, BRIDGE) : mounts
}
