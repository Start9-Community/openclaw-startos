import { T } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import {
  AuthProfile,
  authProfilesJson,
  CLOUD_PROVIDER_KEY_ENV,
  defaultKeyProfile,
} from '../fileModels/authProfiles.json'
import {
  ModelRow,
  modelRefs,
  openclawJson,
  ProviderEntry,
} from '../fileModels/openclaw.json'
import {
  BackendAuth,
  BackendId,
  defaultBackendAuth,
  depApiBaseUrl,
  isLocalBackend,
  LOCAL_BACKENDS,
  manualBackendKey,
} from '../localBackends'
import { i18n } from '../i18n'

const { InputSpec, Value, Variants } = sdk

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
      'Which Maple API key to use.\n- Maple Proxy: let the proxy use the key configured there\n- Custom: send a key entered here',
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
  id: BackendId,
  model: string,
  providers: Providers,
  profiles: Record<string, AuthProfile>,
) {
  const backend = LOCAL_BACKENDS[id]
  const entry = providers[id]
  const row = entry?.models?.find((m) => m.id === model)
  const context = row?.[backend.contextKey]
  const custom =
    profiles[defaultKeyProfile(id)]?.type === 'token' ||
    !!manualBackendKey(id, entry)
  return {
    model,
    keySource: {
      selection: custom ? ('custom' as const) : ('default' as const),
      value: {},
    },
    ...(typeof context === 'number' && Number.isInteger(context) && context > 0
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
  if (isLocalBackend(parsed.provider))
    return {
      selection: parsed.provider,
      value: prefillBackend(parsed.provider, parsed.model, providers, profiles),
    }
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
    default:
      return null
  }
}

type ProviderSelection = (typeof inputSpec._TYPE)['fallback']
type BackendSelection = Extract<ProviderSelection, { selection: BackendId }>
type ModelOptions = Pick<
  BackendSelection['value'],
  'contextWindow' | 'reasoning' | 'vision'
>

type BackendChoice = {
  keySource: 'default' | 'custom'
  customKey: string
  models: Map<string, ModelOptions>
}

const isBackendSelection = (
  choice: ProviderSelection,
): choice is BackendSelection => isLocalBackend(choice.selection)

const sameKeyRequired = () =>
  new Error(
    i18n(
      'Primary and fallback must use the same API key when they share a provider.',
    ),
  )

function mergeKeyInput(first: string, second: string): string {
  if (first && second && first !== second) throw sameKeyRequired()
  return first || second
}

function requireModelId(value: string): string {
  const model = value.trim()
  if (!model) throw new Error(i18n('Enter a model ID.'))
  return model
}

/** A provider has one credential; each provider/model pair has one settings row. */
function selectModel(
  choice: ProviderSelection,
  backends: Map<BackendId, BackendChoice>,
  cloudKeys: Map<string, string>,
): string | undefined {
  if (choice.selection === 'disabled') return undefined
  const id = choice.selection
  if (!isBackendSelection(choice)) {
    const key = choice.value.apiKey?.trim() ?? ''
    cloudKeys.set(id, mergeKeyInput(cloudKeys.get(id) ?? '', key))
    return `${id}/${requireModelId(pickModel(choice.value))}`
  }

  const { value } = choice
  const model = requireModelId(value.model)
  const keySource = value.keySource.selection
  const backend = backends.get(choice.selection) ?? {
    keySource,
    customKey: '',
    models: new Map<string, ModelOptions>(),
  }
  if (backend.keySource !== keySource) throw sameKeyRequired()
  if (value.keySource.selection === 'custom')
    backend.customKey = mergeKeyInput(
      backend.customKey,
      value.keySource.value.customKey?.trim() ?? '',
    )

  const { contextWindow, reasoning, vision } = value
  const previous = backend.models.get(model)
  if (
    previous &&
    (previous.contextWindow !== contextWindow ||
      previous.reasoning !== reasoning ||
      previous.vision !== vision)
  )
    throw new Error(
      i18n(
        'Primary and fallback must use the same settings for the same model.',
      ),
    )

  backend.models.set(model, { contextWindow, reasoning, vision })
  backends.set(choice.selection, backend)
  return `${id}/${model}`
}

async function resolveBackendAuth(
  effects: T.Effects,
  id: BackendId,
  choice: BackendChoice,
  onDisk: ProviderEntry | undefined,
  profiles: Record<string, AuthProfile>,
): Promise<BackendAuth> {
  const profile = defaultKeyProfile(id)
  if (choice.keySource === 'default') {
    delete profiles[profile]
    const auth = await defaultBackendAuth(effects, id)
    if (auth) return auth
    throw new Error(
      i18n(
        "The selected local backend's API key could not be read. Make sure it is installed, running, and up to date, then run Configure AI Provider again.",
      ),
    )
  }

  const saved = profiles[profile]
  const apiKey =
    choice.customKey ||
    (saved?.type === 'token' && saved.token) ||
    manualBackendKey(id, onDisk)
  if (!apiKey)
    throw new Error(
      i18n('Enter a Custom API Key, or choose the other API Key option.'),
    )

  if (typeof apiKey === 'string')
    profiles[profile] = { type: 'token', provider: id, token: apiKey }
  return { auth: 'api-key', apiKey }
}

function updateModelRows(
  existing: ModelRow[],
  contextKey: (typeof LOCAL_BACKENDS)[BackendId]['contextKey'],
  options: BackendChoice['models'],
): ModelRow[] {
  const rows = [...existing]
  for (const [id, model] of options) {
    const index = rows.findIndex((row) => row.id === id)
    const row: ModelRow = { ...(rows[index] ?? { id, name: id }) }
    row.input = [
      ...(row.input ?? ['text']).filter((input) => input !== 'image'),
      ...(model.vision ? ['image'] : []),
    ]
    row.reasoning = model.reasoning
    if (model.contextWindow) row[contextKey] = model.contextWindow
    else delete row[contextKey]
    if (index === -1) rows.push(row)
    else rows[index] = row
  }
  return rows
}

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
    const cfg = await openclawJson
      .read()
      .once()
      .catch(() => undefined)
    const model = modelRefs(cfg?.agents?.defaults?.model)
    const providers = cfg?.models?.providers ?? {}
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

    const backends = new Map<BackendId, BackendChoice>()
    const cloudKeys = new Map<string, string>()
    const primary = selectModel(input.primary, backends, cloudKeys)
    const fallbackId = selectModel(input.fallback, backends, cloudKeys)

    const profiles: Record<string, AuthProfile> = { ...existing }
    // Drop our managed cloud defaults; re-add only the selected providers.
    // Separately-created profiles (e.g. OAuth, named accounts) are preserved.
    for (const provider of Object.keys(CLOUD_PROVIDER_KEY_ENV))
      delete profiles[defaultKeyProfile(provider)]
    for (const [provider, key] of cloudKeys) {
      const profile = defaultKeyProfile(provider)
      const previous = existing[profile]
      const token = key || (previous?.type === 'token' && previous.token)
      if (token) profiles[profile] = { type: 'token', provider, token }
    }

    const providers: Providers = {}
    const existingProviders =
      (await openclawJson.read((c) => c.models?.providers).once()) ?? {}
    for (const [id, choice] of backends) {
      const backend = LOCAL_BACKENDS[id]
      const onDisk = existingProviders[id]
      const auth = await resolveBackendAuth(
        effects,
        id,
        choice,
        onDisk,
        profiles,
      )
      const baseUrl = await depApiBaseUrl(effects, id)
      if (!baseUrl)
        throw new Error(
          i18n(
            'The selected local backend is not yet reachable on the internal network. Make sure it is installed and running, then run Configure AI Provider again.',
          ),
        )
      providers[id] = {
        ...auth,
        baseUrl,
        api: backend.api,
        timeoutSeconds: 300,
        models: updateModelRows(
          onDisk?.models ?? [],
          backend.contextKey,
          choice.models,
        ),
      }
    }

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
