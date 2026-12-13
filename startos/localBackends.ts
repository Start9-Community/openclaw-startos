import { T } from '@start9labs/start-sdk'
import { authProfilesJson } from './fileModels/authProfiles.json'
import { openclawJson } from './fileModels/openclaw.json'
import { sdk } from './sdk'
import { DependencyKeySource, readDependencyApiKey } from './utils'

// Backends served by another StartOS package route to it over the LXC bridge.
// Configure AI Provider writes a `models.providers.<id>` entry pointing at the
// dependency's resolved bridge endpoint (`depApiBaseUrl` + `path`); the union
// key is also the `provider/model` prefix, and `packageId` is the dependency
// dependencies.ts gates on. Ollama uses its native API (`api: "ollama"`, NO
// `/v1` — `/v1` breaks tool calling); the rest are OpenAI-compatible (`/v1`).
// needsKey backends read a real key off the dependency's volume — the published
// `public/credentials.json` unless `keySource` says otherwise; the rest take
// any value. String-literal host and interface ids because these are optional
// runtime deps, not npm `-startos` packages whose constants we could import.
export const LOCAL_BACKENDS: Record<
  string,
  {
    packageId: string
    path: string
    api: string
    needsKey: boolean
    keySource?: DependencyKeySource
    // The form offers a key of the user's own in place of the dependency's. It
    // is saved as the backend's auth profile (`customKeyProfile`), and while
    // that profile exists the dependency's key is left alone.
    customKey?: true
    hostId: string
    interfaceId: string
    // The action's form asks for the model's context window and capabilities,
    // for a backend OpenClaw has no way to probe for them.
    modelFields?: true
  }
> = {
  ollama: {
    packageId: 'ollama',
    path: '',
    api: 'ollama',
    needsKey: false,
    hostId: 'api-multi',
    interfaceId: 'api',
  },
  vllm: {
    packageId: 'vllm',
    path: '/v1',
    api: 'openai-completions',
    needsKey: true,
    hostId: 'api-multi',
    interfaceId: 'api',
  },
  // llama.cpp's `api-multi` host is Basic-gated for browsers; its key-gated
  // `api-key` host is the one that accepts the published Bearer key.
  'llama-cpp': {
    packageId: 'llama-cpp',
    path: '/v1',
    api: 'openai-completions',
    needsKey: true,
    hostId: 'api-key',
    interfaceId: 'openai-api',
  },
  // Maple Proxy forwards to Maple's hosted enclaves, so this one is not local
  // inference. The proxy spends its own key only on a request that carries
  // none, and OpenClaw always sends one, so the key to send is the proxy's
  // own: `MAPLE_API_KEY` in the `store.json` on its `main` volume (it publishes
  // no `credentials.json`). Its model list carries no context window.
  maple: {
    packageId: 'maple-proxy',
    modelFields: true,
    path: '/v1',
    api: 'openai-completions',
    needsKey: true,
    keySource: { volumeId: 'main', file: 'store.json', field: 'MAPLE_API_KEY' },
    customKey: true,
    hostId: 'api-multi',
    interfaceId: 'api',
  },
}

/** The auth profile holding a key the user entered for this backend. */
export const customKeyProfile = (id: string) => `${id}:default`

/** The backend's OpenAI/Ollama base URL over the LXC bridge, or undefined. */
export const depApiBaseUrl = async (effects: T.Effects, id: string) => {
  const { packageId, hostId, interfaceId, path } = LOCAL_BACKENDS[id]
  const url = await sdk.host
    .get(effects, { hostId, packageId }, (host) => {
      const iface =
        host &&
        Object.values(host.bindings)
          .flatMap((b) => Object.values(b.interfaces))
          .find((i) => i.id === interfaceId)
      return iface
        ? iface.addressInfo
            .filter({ kind: 'bridge', predicate: (h) => !h.ssl })
            .format('urlstring')[0]
        : undefined
    })
    .once()
  return url ? `${url}${path}` : undefined
}

/** The key to send the backend: the dependency's own key, or a placeholder. */
export const depApiKey = async (effects: T.Effects, id: string) => {
  const { needsKey, packageId, keySource } = LOCAL_BACKENDS[id]
  return needsKey
    ? readDependencyApiKey(effects, packageId, keySource)
    : 'startos'
}

/**
 * Repoint every configured local backend at its current address and key.
 * openclaw.json holds both as literals written by Configure AI Provider, so
 * they go stale when a backend moves its API to another host or rotates its
 * key. Unresolvable values are left as they are. A key the user entered in
 * the action comes from its auth profile instead of the backend.
 */
export async function refreshLocalBackends(effects: T.Effects): Promise<void> {
  const providers =
    (await openclawJson.read((c) => c.models?.providers).once()) ?? {}
  const profiles = (await authProfilesJson.read((p) => p.profiles).once()) ?? {}
  const updates: Record<string, { baseUrl?: string; apiKey?: string }> = {}

  for (const [id, entry] of Object.entries(providers)) {
    if (!(id in LOCAL_BACKENDS) || !entry) continue
    const baseUrl = await depApiBaseUrl(effects, id)
    // A keyless backend's key is the user's to set; only a published one heals.
    const custom =
      LOCAL_BACKENDS[id].customKey && profiles[customKeyProfile(id)]
    const apiKey =
      custom?.type === 'token'
        ? custom.token
        : LOCAL_BACKENDS[id].needsKey
          ? await depApiKey(effects, id)
          : null
    const update = {
      ...(baseUrl && baseUrl !== entry.baseUrl ? { baseUrl } : {}),
      ...(apiKey && apiKey !== entry.apiKey ? { apiKey } : {}),
    }
    if (Object.keys(update).length) updates[id] = update
  }

  if (Object.keys(updates).length) {
    await openclawJson.merge(effects, { models: { providers: updates } })
  }
}
