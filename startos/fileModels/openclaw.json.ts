import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

// Every `merge` re-parses the whole file through this shape: unknown keys
// survive, but a known key whose value the shape rejects is deleted. So each
// modeled key must accept everything OpenClaw accepts there.

/** A literal or a SecretRef object, which OpenClaw validates itself. */
const secretInputSchema = z.union([
  z.string(),
  z.record(z.string(), z.unknown()),
])
export type SecretInput = z.infer<typeof secretInputSchema>

const telegramChannelShape = z.looseObject({
  enabled: z.boolean().optional().catch(undefined),
  botToken: secretInputSchema.optional().catch(undefined),
  dmPolicy: z.string().optional().catch(undefined),
})

const whatsappChannelShape = z.looseObject({
  dmPolicy: z.string().optional().catch(undefined),
  allowFrom: z
    .array(z.union([z.string(), z.number()]))
    .optional()
    .catch(undefined),
})

const simplexChannelShape = z.looseObject({
  enabled: z.boolean().optional().catch(undefined),
  dmPolicy: z.string().optional().catch(undefined),
  connection: z
    .looseObject({
      wsUrl: z.string().optional().catch(undefined),
      filesFolder: z.string().optional().catch(undefined),
      outboundFolder: z.string().optional().catch(undefined),
      outboundFolderOnClient: z.string().optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
})

const signalChannelShape = z.looseObject({
  enabled: z.boolean().optional().catch(undefined),
  account: z.string().optional().catch(undefined),
  dmPolicy: z.string().optional().catch(undefined),
  allowFrom: z
    .array(z.union([z.string(), z.number()]))
    .optional()
    .catch(undefined),
  transport: z
    .looseObject({
      kind: z.string().optional().catch(undefined),
      url: z.string().optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
})

const authSchema = z.looseObject({
  mode: z.literal('password').catch('password'),
  password: secretInputSchema.optional().catch(undefined),
})

// allowedOrigins is the UI interface's own origins, written by main.ts each
// start; with it, OpenClaw's Host-header origin fallback stays off. OpenClaw
// still accepts same-host private-IP and `.local` origins outside the list.
const controlUiSchema = z.looseObject({
  enabled: z.literal(true).catch(true),
  allowedOrigins: z.array(z.string()).optional().catch(undefined),
  dangerouslyAllowHostHeaderOriginFallback: z.literal(false).catch(false),
})

const gatewaySchema = z.looseObject({
  auth: authSchema.catch(() => authSchema.parse({})),
  controlUi: controlUiSchema.catch(() => controlUiSchema.parse({})),
  trustedProxies: z.array(z.string()).optional().catch(undefined),
})

const modelSchema = z.looseObject({
  primary: z.string().optional().catch(undefined),
  fallbacks: z.array(z.string()).optional().catch(undefined),
})

// A bare `provider/model` string or `{ primary, fallbacks }`; read via `modelRefs`.
const defaultsSchema = z.looseObject({
  model: z.union([z.string(), modelSchema]).optional().catch(undefined),
})

const loadSchema = z.looseObject({
  extraDirs: z.array(z.string()).catch(['/opt/skills']),
})

const skillsSchema = z.looseObject({
  load: loadSchema.catch(() => loadSchema.parse({})),
})

// Custom/local provider catalog (openclaw.json `models.providers`). Configure AI
// Provider writes an entry here for each selected backend that another StartOS
// package serves (Ollama/vLLM/llama.cpp/Maple Proxy), pointing at its
// LXC-bridge endpoint.
const modelRowShape = z.looseObject({
  id: z.string().optional().catch(undefined),
  name: z.string().optional().catch(undefined),
  input: z.array(z.string()).optional().catch(undefined),
})
export type ModelRow = z.infer<typeof modelRowShape>

const providerEntryShape = z.looseObject({
  baseUrl: z.string().optional().catch(undefined),
  apiKey: secretInputSchema.optional().catch(undefined),
  auth: z.string().optional().catch(undefined),
  api: z.string().optional().catch(undefined),
  timeoutSeconds: z.number().optional().catch(undefined),
  models: z.array(modelRowShape).optional().catch(undefined),
})
export type ProviderEntry = z.infer<typeof providerEntryShape>

const modelsSchema = z.looseObject({
  mode: z.string().optional().catch(undefined),
  // Per-entry catch: one malformed provider costs only itself, not the map.
  providers: z
    .record(z.string(), providerEntryShape.optional().catch(undefined))
    .optional()
    .catch(undefined),
})

// Plugin policy (openclaw.json `plugins`). `openclaw plugins install` maintains
// these itself, but Configure SimpleX has to repair them when it skips the
// install (plugin already at/above the pinned version): an installed plugin
// still needs `entries.<id>.enabled` to load, and a restrictive `allow` list
// still has to name it.
const pluginsSchema = z.looseObject({
  allow: z.array(z.string()).optional().catch(undefined),
  deny: z.array(z.string()).optional().catch(undefined),
  entries: z
    .record(
      z.string(),
      z.looseObject({ enabled: z.boolean().optional().catch(undefined) }),
    )
    .optional()
    .catch(undefined),
})

const shape = z.looseObject({
  gateway: gatewaySchema.catch(() => gatewaySchema.parse({})),
  agents: z
    .looseObject({
      defaults: defaultsSchema.catch(() => defaultsSchema.parse({})),
    })
    .optional()
    .catch(undefined),
  models: modelsSchema.optional().catch(undefined),
  skills: skillsSchema.catch(() => skillsSchema.parse({})),
  channels: z
    .looseObject({
      telegram: telegramChannelShape.optional().catch(undefined),
      whatsapp: whatsappChannelShape.optional().catch(undefined),
      'openclaw-simplex': simplexChannelShape.optional().catch(undefined),
      signal: signalChannelShape.optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  plugins: pluginsSchema.optional().catch(undefined),
})

/** `agents.defaults.model` in its object form, whichever form is on disk. */
export function modelRefs(
  model: string | z.infer<typeof modelSchema> | null | undefined,
): { primary?: string; fallbacks?: string[] } {
  return typeof model === 'string' ? { primary: model } : (model ?? {})
}

export function splitModelId(id: string | undefined) {
  if (!id) return undefined
  const i = id.indexOf('/')
  return i === -1
    ? { provider: 'anthropic', model: id }
    : { provider: id.slice(0, i), model: id.slice(i + 1) }
}

export const openclawJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: '.openclaw/openclaw.json' },
  shape,
)
