import { T } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { authProfilesJson, AuthProfile } from '../fileModels/authProfiles.json'
import {
  ModelRow,
  modelRefs,
  openclawJson,
  ProviderEntry,
  SecretInput,
} from '../fileModels/openclaw.json'
import {
  customKeyProfile,
  depApiBaseUrl,
  depApiKey,
  LOCAL_BACKENDS,
  PLACEHOLDER_KEY,
} from '../localBackends'
import { i18n } from '../i18n'

const { InputSpec, Value, Variants } = sdk

// Cloud providers OpenClaw resolves from environment API keys (the path main.ts
// bridges and the only one current OpenClaw builds read at runtime — see #12).
// The union key is OpenClaw's provider prefix in `provider/model` refs; the env
// var is what main.ts sets. Keep both in sync with main.ts `providerKeyEnvVar`.
const MANAGED_PROVIDERS = [
  'anthropic',
  'openai',
  'google',
  'xai',
  'ollama-cloud',
] as const

// Curated default-model catalogs (exact API model id → label). The chosen model
// is only the default; it can be changed anytime from Web UI chat with /model,
// and the Custom Model field below accepts any id not yet listed.
const ANTHROPIC_MODELS = {
  'claude-opus-4-8': i18n('Claude Opus 4.8 — most capable'),
  'claude-opus-4-7': i18n('Claude Opus 4.7'),
  'claude-sonnet-4-6': i18n('Claude Sonnet 4.6 — balanced'),
  'claude-haiku-4-5': i18n('Claude Haiku 4.5 — fast & cheap'),
  'claude-fable-5': i18n('Claude Fable 5 — premium'),
}
const OPENAI_MODELS = {
  'gpt-5.5': i18n('GPT-5.5 — strongest'),
  'gpt-5.4': i18n('GPT-5.4'),
  'gpt-5.4-mini': i18n('GPT-5.4 Mini — fast & cheap'),
}
const GEMINI_MODELS = {
  'gemini-3.1-pro-preview': i18n('Gemini 3.1 Pro'),
  'gemini-3-flash-preview': i18n('Gemini 3 Flash — fast'),
}
const GROK_MODELS = {
  'grok-4.3': i18n('Grok 4.3 — flagship'),
  'grok-build-0.1': i18n('Grok Build 0.1 — agentic coding'),
}

// Default-model dropdown + an optional Custom field, so a brand-new id can be
// used without waiting for a package update. `pickModel` resolves the pair.
const modelDropdown = <V extends Record<string, string>>(
  values: V,
  def: keyof V & string,
) => ({
  model: Value.select({
    name: i18n('Default Model'),
    description: i18n(
      'The model this provider uses by default. Change it anytime from Web UI chat with the /model command.',
    ),
    default: def,
    values,
  }),
  customModel: Value.text({
    name: i18n('Custom Model (optional)'),
    description: i18n(
      'Use an exact model id that is not in the list above. Leave blank to use the dropdown selection.',
    ),
    required: false,
    default: null,
    placeholder: def,
  }),
})

const apiKeyField = (placeholder: string) =>
  Value.text({
    name: i18n('API Key'),
    description: i18n(
      'API key for this provider. Leave blank to keep the key already saved.',
    ),
    required: false,
    default: null,
    masked: true,
    placeholder,
  })

// Resolve the model from a dropdown+custom pair — a filled Custom field wins.
const pickModel = (v: { model?: string; customModel?: string | null }) =>
  (v.customModel ?? '').trim() || v.model || ''

// Prefill a dropdown+custom pair: select a known id, else route an unknown
// (custom) id to the Custom field. Never returns an API key (keys aren't echoed).
const prefillModel = (
  catalog: Record<string, string>,
  id: string | undefined,
) => (!id ? {} : id in catalog ? { model: id } : { customModel: id })

const providerSpec = (
  models: Record<string, string>,
  def: string,
  keyPlaceholder: string,
) =>
  InputSpec.of({
    ...modelDropdown(models, def),
    apiKey: apiKeyField(keyPlaceholder),
  })

const anthropic = {
  name: i18n('Anthropic (Claude)'),
  spec: providerSpec(ANTHROPIC_MODELS, 'claude-opus-4-8', 'sk-ant-...'),
}
const openai = {
  name: i18n('OpenAI (GPT)'),
  spec: providerSpec(OPENAI_MODELS, 'gpt-5.5', 'sk-...'),
}
const google = {
  name: i18n('Google (Gemini)'),
  spec: providerSpec(GEMINI_MODELS, 'gemini-3.1-pro-preview', 'AIza...'),
}
const xai = {
  name: i18n('xAI (Grok)'),
  spec: providerSpec(GROK_MODELS, 'grok-4.3', 'xai-...'),
}

// OpenClaw's `ollama-cloud` provider calls https://ollama.com itself and lists
// that account's models live, so the model is free text.
const ollamaCloud = {
  name: i18n('Ollama (cloud)'),
  spec: InputSpec.of({
    model: Value.text({
      name: i18n('Default Model'),
      description: i18n(
        'The exact model id from the Ollama Cloud catalog. Change it anytime from Web UI chat with the /model command.',
      ),
      required: true,
      default: null,
      placeholder: 'minimax-m2.7',
    }),
    apiKey: apiKeyField('Ollama API key'),
  }),
}

// A backend another package serves takes the served model, which key to send
// it, and what OpenClaw should know about the model; the save handler wires
// baseUrl and the key into openclaw.json `models.providers.<id>`. The model
// fields are there because OpenClaw applies nothing it detects (vision,
// thinking) to a model that has a row of its own, and for vLLM and Maple Proxy
// it detects no context window either.
const backendSpec = (o: {
  modelDescription: string
  modelPlaceholder: string
  keyDescription: string
  keyDefault: string
  customKeyDescription: string
  customKeyPlaceholder?: string
  contextDescription: string
  contextPlaceholder: string
}) =>
  InputSpec.of({
    model: Value.text({
      name: i18n('Default Model'),
      description: o.modelDescription,
      required: true,
      default: null,
      placeholder: o.modelPlaceholder,
    }),
    keySource: Value.union({
      name: i18n('API Key'),
      description: o.keyDescription,
      default: 'default',
      variants: Variants.of({
        default: { name: o.keyDefault, spec: InputSpec.of({}) },
        custom: {
          name: i18n('Custom'),
          spec: InputSpec.of({
            customKey: Value.text({
              name: i18n('Custom API Key'),
              description: o.customKeyDescription,
              required: false,
              default: null,
              masked: true,
              placeholder: o.customKeyPlaceholder ?? null,
            }),
          }),
        },
      }),
    }),
    contextWindow: Value.number({
      name: i18n('Context Window (optional)'),
      description: o.contextDescription,
      required: false,
      default: null,
      integer: true,
      min: 1,
      units: i18n('tokens'),
      placeholder: o.contextPlaceholder,
    }),
    reasoning: Value.toggle({
      name: i18n('Reasoning'),
      description: i18n(
        'Turn on if the model can think before it answers, so OpenClaw sends your thinking level to it.',
      ),
      default: false,
    }),
    vision: Value.toggle({
      name: i18n('Image Input'),
      description: i18n('Turn on if the model accepts images.'),
      default: false,
    }),
  })

const servedModel = i18n(
  'The exact model id your local server serves. Change it anytime from Web UI chat with the /model command.',
)
const publishedKey = i18n(
  'A key to use in place of the one the service publishes. Leave blank to keep the key already saved.',
)

const ollama = {
  name: i18n('Ollama (local)'),
  spec: backendSpec({
    modelDescription: servedModel,
    modelPlaceholder: 'llama3.1:8b',
    keyDescription: i18n(
      'The API key OpenClaw sends.\n- None: Ollama on this server needs no key\n- Custom: a key you enter here',
    ),
    keyDefault: i18n('None'),
    customKeyDescription: i18n(
      'A key to send to Ollama. Leave blank to keep the key already saved.',
    ),
    contextDescription: i18n(
      'How many tokens of context OpenClaw uses with this model; Ollama allocates memory for that many. Leave blank to let OpenClaw detect it, up to 32,768.',
    ),
    contextPlaceholder: '32768',
  }),
}
const vllm = {
  name: i18n('vLLM (local)'),
  spec: backendSpec({
    modelDescription: servedModel,
    modelPlaceholder: 'Qwen/Qwen2.5-7B-Instruct',
    keyDescription: i18n(
      'The API key OpenClaw sends.\n- vLLM: the key vLLM publishes on this server, followed when it changes\n- Custom: a key you enter here',
    ),
    keyDefault: i18n('vLLM'),
    customKeyDescription: publishedKey,
    contextDescription: i18n(
      "The context length vLLM serves this model with, in tokens. OpenClaw does not detect it; leave blank to use OpenClaw's default.",
    ),
    contextPlaceholder: '32768',
  }),
}
const llamacpp = {
  name: i18n('llama.cpp (local)'),
  spec: backendSpec({
    modelDescription: servedModel,
    modelPlaceholder: 'the model your server serves',
    keyDescription: i18n(
      'The API key OpenClaw sends.\n- llama.cpp: the key llama.cpp publishes on this server, followed when it changes\n- Custom: a key you enter here',
    ),
    keyDefault: i18n('llama.cpp'),
    customKeyDescription: publishedKey,
    contextDescription: i18n(
      'How many tokens of context OpenClaw uses with this model; no more than llama.cpp serves it with. Leave blank to let OpenClaw detect it.',
    ),
    contextPlaceholder: '16384',
  }),
}
const maple = {
  name: i18n('Maple (via Maple Proxy)'),
  spec: backendSpec({
    modelDescription: i18n(
      'The exact model id from the Maple catalog. Change it anytime from Web UI chat with the /model command.',
    ),
    modelPlaceholder: 'kimi-k3-1-pro',
    keyDescription: i18n(
      'The Maple API key OpenClaw sends.\n- Maple Proxy: the key set in Maple Proxy, followed when it changes\n- Custom: a key you enter here',
    ),
    keyDefault: i18n('Maple Proxy'),
    customKeyDescription: i18n(
      'A Maple API key to use in place of the one set in Maple Proxy. Leave blank to keep the key already saved.',
    ),
    customKeyPlaceholder: 'maple-api-key-...',
    contextDescription: i18n(
      "The model's context window in tokens. Maple Proxy does not report it; leave blank to use OpenClaw's default.",
    ),
    contextPlaceholder: '262144',
  }),
}

// In the order the form lists them: alphabetical by name.
const allVariants = {
  anthropic,
  google,
  'llama-cpp': llamacpp,
  maple,
  'ollama-cloud': ollamaCloud,
  ollama,
  openai,
  vllm,
  xai,
}

const primaryVariants = Variants.of(allVariants)
const fallbackVariants = Variants.of({
  disabled: { name: i18n('Disabled'), spec: InputSpec.of({}) },
  ...allVariants,
})

const inputSpec = InputSpec.of({
  primary: Value.union({
    name: i18n('Primary Provider'),
    description: i18n(
      'The backend your agent uses by default.\n- Anthropic (Claude): needs an Anthropic API key\n- Google (Gemini): needs a Google Gemini API key\n- llama.cpp (local): the llama.cpp service on this server, added as a dependency\n- Maple (via Maple Proxy): the Maple Proxy service on this server, added as a dependency; uses the API key set there unless you enter another\n- Ollama (cloud): needs an Ollama API key\n- Ollama (local): the Ollama service on this server, added as a dependency\n- OpenAI (GPT): needs an OpenAI API key\n- vLLM (local): the vLLM service on this server, added as a dependency\n- xAI (Grok): needs an xAI API key',
    ),
    default: 'anthropic',
    variants: primaryVariants,
  }),
  fallback: Value.union({
    name: i18n('Fallback Provider (optional)'),
    description: i18n(
      'Used automatically when the primary is rate-limited or unavailable.\n- Disabled: no fallback\n- Any other choice: a backend from the same list as Primary Provider',
    ),
    default: 'disabled',
    variants: fallbackVariants,
  }),
})

// --- Prefill helpers ---

type Providers = Record<string, ProviderEntry | undefined>

function splitModelId(id: string | undefined) {
  if (!id) return undefined
  const i = id.indexOf('/')
  return i === -1
    ? { provider: 'anthropic', model: id }
    : { provider: id.slice(0, i), model: id.slice(i + 1) }
}

// A backend's form value, read back off its stored entry. The key itself is
// never echoed, only which choice is in use: Custom when a key is saved for
// it, or when a keyless backend carries a key (or SecretRef) set by hand. A
// blank context window is left out: the form rejects a null prefill for it.
function prefillBackend(
  id: string,
  model: string,
  providers: Providers,
  profiles: Record<string, AuthProfile>,
) {
  const backend = LOCAL_BACKENDS[id]
  const entry = providers[id]
  const row = entry?.models?.find((m) => m.id === model)
  const context = row?.[backend.contextKey]
  const custom =
    profiles[customKeyProfile(id)]?.type === 'token' ||
    (!backend.needsKey && !!entry?.apiKey && entry.apiKey !== PLACEHOLDER_KEY)
  return {
    model,
    keySource: {
      selection: custom ? ('custom' as const) : ('default' as const),
      value: {},
    },
    ...(typeof context === 'number' && context > 0
      ? { contextWindow: context }
      : {}),
    reasoning: row?.reasoning === true,
    vision: !!row?.input?.includes('image'),
  }
}

// Reconstruct a provider union value from a stored `provider/model` ref. Returns
// null for an unknown/unmanaged provider so the caller can fall back.
function prefillProvider(
  id: string | undefined,
  providers: Providers,
  profiles: Record<string, AuthProfile>,
) {
  const parsed = splitModelId(id)
  if (!parsed) return null
  switch (parsed.provider) {
    case 'anthropic':
      return {
        selection: 'anthropic' as const,
        value: prefillModel(ANTHROPIC_MODELS, parsed.model),
      }
    case 'openai':
      return {
        selection: 'openai' as const,
        value: prefillModel(OPENAI_MODELS, parsed.model),
      }
    case 'google':
      return {
        selection: 'google' as const,
        value: prefillModel(GEMINI_MODELS, parsed.model),
      }
    case 'xai':
      return {
        selection: 'xai' as const,
        value: prefillModel(GROK_MODELS, parsed.model),
      }
    case 'ollama-cloud':
      return {
        selection: 'ollama-cloud' as const,
        value: { model: parsed.model },
      }
    case 'ollama':
    case 'vllm':
    case 'llama-cpp':
    case 'maple':
      return {
        selection: parsed.provider,
        value: prefillBackend(
          parsed.provider,
          parsed.model,
          providers,
          profiles,
        ),
      }
    default:
      return null
  }
}

// --- Save helper ---

type ProviderUnion = {
  selection: string
  value: {
    model?: string
    customModel?: string | null
    apiKey?: string | null
    keySource?: { selection: string; value: { customKey?: string | null } }
    contextWindow?: number | null
    reasoning?: boolean
    vision?: boolean
  }
}

// --- Action ---

export const configureApiCredentials = sdk.Action.withInput(
  'configure-api-credentials',

  async ({ effects }) => ({
    name: i18n('Configure AI Provider'),
    description: i18n(
      'Choose the AI backend your agent uses — a cloud provider (with an API key) or a local model server (Ollama, vLLM, llama.cpp) — pick a model, and optionally add a fallback.',
    ),
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  inputSpec,

  // Pre-fill provider + model from the stored config. API keys are never echoed
  // back into the form (the field's `default: null` leaves them blank).
  async ({ effects }) => {
    const model = modelRefs(
      await openclawJson
        .read((c) => c.agents?.defaults?.model)
        .once()
        .catch(() => undefined),
    )

    const providers =
      (await openclawJson
        .read((c) => c.models?.providers)
        .once()
        .catch(() => undefined)) ?? {}
    const profiles: Record<string, AuthProfile> =
      (await authProfilesJson
        .read((p) => p.profiles)
        .once()
        .catch(() => undefined)) ?? {}

    return {
      primary: prefillProvider(model.primary, providers, profiles) ?? {
        selection: 'anthropic' as const,
        value: {},
      },
      fallback: prefillProvider(model.fallbacks?.[0], providers, profiles) ?? {
        selection: 'disabled' as const,
        value: {},
      },
    }
  },

  // Save: cloud providers write a token profile (bridged to env by main.ts);
  // local backends write a `models.providers.<id>` entry. Both set the
  // `provider/model` refs in openclaw.json, then restart.
  async ({ effects, input }) => {
    const existing: Record<string, AuthProfile> =
      (await authProfilesJson.read((p) => p.profiles).once()) ?? {}

    const profiles: Record<string, AuthProfile> = { ...existing }
    // Drop our managed cloud defaults; re-add only the providers selected below.
    // Separately-created profiles (e.g. OAuth, named accounts) are preserved.
    for (const p of MANAGED_PROVIDERS) delete profiles[`${p}:default`]

    type LocalEntry = {
      baseUrl: string
      apiKey: SecretInput
      api: string
      timeoutSeconds: number
      models: ModelRow[]
    }
    // models.providers entries for the selected local backend(s), deep-merged
    // into openclaw.json. A backend the user has stopped using lingers
    // harmlessly (inert once unreferenced; its dependency is dropped by
    // dependencies.ts).
    const providers: Record<string, LocalEntry> = {}
    // The merge replaces `models` whole, so start from the rows on disk.
    const existingProviders =
      (await openclawJson.read((c) => c.models?.providers).once()) ?? {}

    const resolve = async (u: ProviderUnion): Promise<string | undefined> => {
      if (u.selection === 'disabled') return undefined
      const sel = u.selection

      // Cloud provider — API key bridged to env via main.ts.
      if ((MANAGED_PROVIDERS as readonly string[]).includes(sel)) {
        const prev = existing[`${sel}:default`]
        const key =
          (u.value.apiKey ?? '').trim() ||
          (prev?.type === 'token' ? prev.token : undefined)
        if (key) {
          profiles[`${sel}:default`] = {
            type: 'token',
            provider: sel,
            token: key,
          }
        }
        return `${sel}/${pickModel(u.value)}`
      }

      // A backend another package serves — a provider in models.providers.
      const backend = LOCAL_BACKENDS[sel]
      const model = (u.value.model ?? '').trim()
      const onDisk = existingProviders[sel]
      const profileId = customKeyProfile(sel)
      let apiKey: SecretInput | null
      if (u.value.keySource?.selection === 'custom') {
        // A key of the user's own is saved as the backend's auth profile,
        // which is also what tells the next start not to replace it with the
        // dependency's. Blank keeps the one saved, or the one already in use.
        const prev = existing[profileId]
        const inUse =
          onDisk?.apiKey !== PLACEHOLDER_KEY ? onDisk?.apiKey : undefined
        const key =
          (u.value.keySource.value.customKey ?? '').trim() ||
          (prev?.type === 'token' && prev.token) ||
          (typeof inUse === 'string' && inUse)
        if (key) {
          profiles[profileId] = { type: 'token', provider: sel, token: key }
          apiKey = key
        } else if (!backend.needsKey && inUse) {
          // A SecretRef set by hand on a keyless backend. No start rewrites
          // that backend's key, so it stays where it is.
          apiKey = inUse
        } else {
          throw new Error(
            i18n('Enter a Custom API Key, or choose the other API Key option.'),
          )
        }
      } else {
        delete profiles[profileId]
        apiKey = await depApiKey(effects, sel)
        if (!apiKey) {
          throw new Error(
            sel === 'maple'
              ? i18n(
                  'Maple Proxy has no API key to use. Make sure it is installed and has a key set in its Configure action, then run Configure AI Provider again — or choose Custom and enter a key here.',
                )
              : i18n(
                  "The selected local backend's API key could not be read. Make sure it is installed, running, and up to date, then run Configure AI Provider again.",
                ),
          )
        }
      }
      const baseUrl = await depApiBaseUrl(effects, sel)
      if (!baseUrl) {
        throw new Error(
          i18n(
            'The selected local backend is not yet reachable on the internal network. Make sure it is installed and running, then run Configure AI Provider again.',
          ),
        )
      }
      const entry: LocalEntry = providers[sel] ?? {
        baseUrl,
        apiKey,
        api: backend.api,
        timeoutSeconds: 300,
        models: [...(onDisk?.models ?? [])],
      }
      // Primary and fallback can be the same backend; the later choice wins.
      entry.apiKey = apiKey
      // Overriding models.providers disables auto-discovery, so the chosen model
      // must be listed explicitly for OpenClaw to treat it as known. The form
      // owns three things on its row: the backend's context key, `reasoning`,
      // and `image` in `input`. Anything else (name, cost, compat) is the
      // user's and stays.
      if (model) {
        const at = entry.models.findIndex((m) => m.id === model)
        const row: ModelRow = {
          ...(at === -1 ? { id: model, name: model } : entry.models[at]),
        }
        row.input = [
          ...(row.input ?? ['text']).filter((i) => i !== 'image'),
          ...(u.value.vision ? ['image'] : []),
        ]
        row.reasoning = !!u.value.reasoning
        if (u.value.contextWindow) {
          row[backend.contextKey] = u.value.contextWindow
        } else {
          delete row[backend.contextKey]
        }
        if (at === -1) entry.models.push(row)
        else entry.models[at] = row
      }
      providers[sel] = entry
      return `${sel}/${model}`
    }

    const primary = await resolve(input.primary as ProviderUnion)
    const fallbackId = await resolve(input.fallback as ProviderUnion)

    await authProfilesJson.write(effects, { profiles })
    await openclawJson.merge(effects, {
      models: { mode: 'merge', providers },
      agents: {
        defaults: {
          model: { primary, fallbacks: fallbackId ? [fallbackId] : [] },
        },
      },
    })

    // dependencies.ts reads the model selection reactively, so writing the
    // config above already updates the local-backend dependency — just restart.
    await effects.restart()
  },
)
