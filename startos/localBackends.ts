import { T } from '@start9labs/start-sdk'
import {
  AuthProfile,
  authProfilesJson,
  CLOUD_PROVIDER_KEY_ENV,
  providerToken,
} from './fileModels/authProfiles.json'
import {
  modelRefs,
  openclawJson,
  ProviderEntry,
  SecretInput,
  splitModelId,
} from './fileModels/openclaw.json'
import { sdk } from './sdk'
import { readDependencyApiKey } from './utils'

type Backend = {
  packageId: string
  path: string
  api: string
  defaultKey: 'published' | 'placeholder' | 'proxy'
  hostId: string
  interfaceId: string
  contextKey: 'contextWindow' | 'contextTokens'
}

/** Backends served by other StartOS packages, keyed by OpenClaw provider ID. */
export const LOCAL_BACKENDS = {
  ollama: {
    packageId: 'ollama',
    path: '',
    api: 'ollama',
    defaultKey: 'placeholder',
    hostId: 'api-multi',
    interfaceId: 'api',
    contextKey: 'contextTokens',
  },
  vllm: {
    packageId: 'vllm',
    path: '/v1',
    api: 'openai-completions',
    defaultKey: 'published',
    hostId: 'api-multi',
    interfaceId: 'api',
    contextKey: 'contextWindow',
  },
  // llama.cpp's `api-multi` host is Basic-gated for browsers; its key-gated
  // `api-key` host is the one that accepts the published Bearer key.
  'llama-cpp': {
    packageId: 'llama-cpp',
    path: '/v1',
    api: 'openai-completions',
    defaultKey: 'published',
    hostId: 'api-key',
    interfaceId: 'openai-api',
    contextKey: 'contextTokens',
  },
  maple: {
    packageId: 'maple-proxy',
    path: '/v1',
    api: 'openai-completions',
    defaultKey: 'proxy',
    hostId: 'api-multi',
    interfaceId: 'api',
    contextKey: 'contextWindow',
  },
} as const satisfies Record<string, Backend>

export type BackendId = keyof typeof LOCAL_BACKENDS

export const isLocalBackend = (id: string): id is BackendId =>
  Object.hasOwn(LOCAL_BACKENDS, id)

export type Providers = Record<string, ProviderEntry | undefined>

/** Checks package-managed selections. OpenClaw owns unmanaged provider setup. */
export function hasConfiguredModel(
  selected: ReturnType<typeof modelRefs>,
  providers: Providers,
  profiles: Record<string, AuthProfile>,
): boolean {
  return [selected.primary, ...(selected.fallbacks ?? [])].some((ref) => {
    const model = splitModelId(ref)
    if (!model?.provider || !model.model) return false
    const { provider } = model
    const entry = providers[provider]
    if (isLocalBackend(provider)) return !!entry?.baseUrl
    if (!Object.hasOwn(CLOUD_PROVIDER_KEY_ENV, provider)) return true
    return !!(
      providerToken(profiles, provider) ||
      entry?.apiKey ||
      entry?.baseUrl
    )
  })
}

const PLACEHOLDER_KEY = 'startos'

export type BackendAuth = {
  auth: 'api-key' | 'none' | undefined
  apiKey: SecretInput | undefined
}

export function manualBackendKey(
  id: BackendId,
  entry: ProviderEntry | undefined,
) {
  const key = entry?.apiKey
  if (
    LOCAL_BACKENDS[id].defaultKey === 'published' ||
    entry?.auth === 'none' ||
    key === PLACEHOLDER_KEY
  )
    return undefined
  return key
}

/** The backend's OpenAI/Ollama base URL over the LXC bridge, or undefined. */
export const depApiBaseUrl = async (effects: T.Effects, id: BackendId) => {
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

export async function defaultBackendAuth(
  effects: T.Effects,
  id: BackendId,
): Promise<BackendAuth | null> {
  const backend = LOCAL_BACKENDS[id]
  switch (backend.defaultKey) {
    case 'proxy':
      // Maple Proxy uses its configured key only without a Bearer header.
      return { auth: 'none', apiKey: undefined }
    case 'placeholder':
      return { auth: undefined, apiKey: PLACEHOLDER_KEY }
    case 'published': {
      const apiKey = await readDependencyApiKey(effects, backend.packageId)
      return apiKey ? { auth: 'api-key', apiKey } : null
    }
  }
}

/** Re-resolves bridge addresses and published keys. Keeps unresolved values. */
export async function refreshLocalBackends(effects: T.Effects): Promise<void> {
  const providers =
    (await openclawJson.read((c) => c.models?.providers).once()) ?? {}
  const profiles = (await authProfilesJson.read((p) => p.profiles).once()) ?? {}
  const updates: Record<string, Partial<ProviderEntry>> = {}

  for (const [id, entry] of Object.entries(providers)) {
    if (!isLocalBackend(id) || !entry) continue
    const baseUrl = await depApiBaseUrl(effects, id)
    const custom = providerToken(profiles, id)
    const auth = custom
      ? { auth: 'api-key', apiKey: custom }
      : LOCAL_BACKENDS[id].defaultKey === 'published'
        ? await defaultBackendAuth(effects, id)
        : null
    const update = {
      ...(baseUrl && baseUrl !== entry.baseUrl ? { baseUrl } : {}),
      ...(auth && (auth.apiKey !== entry.apiKey || auth.auth !== entry.auth)
        ? auth
        : {}),
    }
    if (Object.keys(update).length) updates[id] = update
  }

  if (Object.keys(updates).length) {
    await openclawJson.merge(effects, { models: { providers: updates } })
  }
}
