import { T, z } from '@start9labs/start-sdk'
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
import { readDependencyApiKey, runOpenclawCli } from './utils'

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

const openClawAuthStatus = z.object({
  auth: z.object({
    providers: z.array(
      z.object({
        provider: z.string(),
        effective: z.object({
          kind: z.enum([
            'env',
            'models.json',
            'profiles',
            'synthetic',
            'missing',
          ]),
        }),
      }),
    ),
    runtimeAuthRoutes: z.array(
      z.object({
        provider: z.string(),
        status: z.string(),
        authStatus: z.string().optional(),
      }),
    ),
  }),
})

const gatewayAuthStatus = z.object({
  providers: z.array(
    z.object({ provider: z.string(), profiles: z.array(z.unknown()) }),
  ),
})

async function cliJson(effects: T.Effects, name: string, args: string[]) {
  const result = await runOpenclawCli(effects, name, args, 60_000)
  return result.exitCode === 0 ? JSON.parse(String(result.stdout)) : null
}

async function openClawConfiguredProviders(effects: T.Effects) {
  try {
    const stored = await cliJson(effects, 'model-auth-status', [
      'models',
      'status',
      '--json',
    ])
    if (stored) {
      const { auth } = openClawAuthStatus.parse(stored)
      return new Set([
        ...auth.providers
          .filter(({ effective }) => effective.kind !== 'missing')
          .map(({ provider }) => provider),
        ...auth.runtimeAuthRoutes
          .filter(
            ({ status, authStatus }) =>
              status === 'usable' || authStatus === 'usable',
          )
          .map(({ provider }) => provider),
      ])
    }
    // A running gateway holds the state lock and the CLI is refused the read
    // from this PID namespace, so ask the gateway for its saved sign-ins.
    const live = await cliJson(effects, 'gateway-auth-status', [
      'gateway',
      'call',
      'models.authStatus',
      '--json',
    ])
    if (!live) return null
    return new Set(
      gatewayAuthStatus
        .parse(live)
        .providers.filter(({ profiles }) => profiles.length)
        .map(({ provider }) => provider),
    )
  } catch {
    return null
  }
}

/** Checks configuration, not reachability. Null if auth status is unavailable. */
export async function hasConfiguredModel(
  effects: T.Effects,
  selected: ReturnType<typeof modelRefs>,
  providers: Providers,
  profiles: Record<string, AuthProfile>,
): Promise<boolean | null> {
  const cloudProviders = new Set<string>()
  for (const ref of [selected.primary, ...(selected.fallbacks ?? [])]) {
    const model = splitModelId(ref)
    if (!model?.provider || !model.model) continue
    const { provider } = model
    const entry = providers[provider]
    if (isLocalBackend(provider)) {
      if (entry?.baseUrl) return true
      continue
    }
    if (
      !Object.hasOwn(CLOUD_PROVIDER_KEY_ENV, provider) ||
      providerToken(profiles, provider) ||
      entry?.apiKey ||
      (entry?.auth === 'none' && entry.baseUrl)
    )
      return true
    cloudProviders.add(provider)
  }
  if (!cloudProviders.size) return false
  const configured = await openClawConfiguredProviders(effects)
  if (configured === null) return null
  return [...cloudProviders].some((provider) => configured.has(provider))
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
