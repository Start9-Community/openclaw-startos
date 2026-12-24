import { T } from '@start9labs/start-sdk'
import { sdk } from './sdk'
import {
  modelRefs,
  openclawJson,
  splitModelId,
} from './fileModels/openclaw.json'
import { simplexJson } from './fileModels/simplex.json'
import { signalJson } from './fileModels/signal.json'
import { BackendId, LOCAL_BACKENDS } from './localBackends'
import { SIGNAL_BRIDGE_ID } from './signal'
import { SIMPLEX_BRIDGE_ID } from './simplex'

// Reactive read: OpenClaw rewrites the model selection itself (e.g. /model in
// chat), so the local-backend dependency tracks the active provider with no
// explicit re-trigger needed. Keyed by the `provider/...` prefix, the key of
// the backend in LOCAL_BACKENDS.
const providerInUse =
  (id: BackendId) =>
  async ({ effects }: { effects: T.Effects }) => {
    const model = modelRefs(
      await openclawJson.read((c) => c.agents?.defaults?.model).const(effects),
    )
    return [model.primary, ...(model.fallbacks ?? [])].some(
      (ref) => splitModelId(ref)?.provider === id,
    )
  }

const ollama = sdk.Dependency.optional(LOCAL_BACKENDS.ollama.packageId, {
  description: {
    en_US:
      'Optional: run local LLMs with Ollama. Select it as your backend in the Configure AI Provider action.',
  },
  metadata: {
    icon: 'https://raw.githubusercontent.com/Start9Labs/ollama-startos/master/icon.svg',
    title: 'Ollama',
  },
  versionRange: '>=0.31.2:2',
  kind: 'running',
  healthChecks: ['primary'],
  enabled: providerInUse('ollama'),
})

const vllm = sdk.Dependency.optional(LOCAL_BACKENDS.vllm.packageId, {
  description: {
    en_US:
      "Optional: serve local LLMs through vLLM's OpenAI-compatible API. Select it as your backend in the Configure AI Provider action.",
  },
  metadata: {
    icon: 'https://raw.githubusercontent.com/Start9Labs/vllm-startos/master/icon.svg',
    title: 'vLLM',
  },
  versionRange: '>=0.23.1-rc.0:13',
  kind: 'running',
  healthChecks: ['primary'],
  enabled: providerInUse('vllm'),
})

const llamaCpp = sdk.Dependency.optional(
  LOCAL_BACKENDS['llama-cpp'].packageId,
  {
    description: {
      en_US:
        'Optional: run local GGUF models with llama.cpp. Select it as your backend in the Configure AI Provider action.',
    },
    metadata: {
      icon: 'https://raw.githubusercontent.com/Start9Labs/llama-cpp-startos/master/icon.png',
      title: 'llama.cpp',
    },
    versionRange: '>=11960:1',
    kind: 'running',
    healthChecks: ['primary'],
    enabled: providerInUse('llama-cpp'),
  },
)

const mapleProxy = sdk.Dependency.optional(LOCAL_BACKENDS.maple.packageId, {
  description: {
    en_US:
      "Optional: use Maple's hosted models through Maple Proxy. Select it as your backend in the Configure AI Provider action; OpenClaw uses the API key set in Maple Proxy unless you enter another.",
  },
  metadata: {
    icon: 'https://raw.githubusercontent.com/Start9-Community/maple-proxy-startos/master/icon.png',
    title: 'Maple Proxy',
  },
  versionRange: '>=0.4.2:0',
  kind: 'running',
  healthChecks: ['maple-proxy'],
  enabled: providerInUse('maple'),
})

const simplexBridge = sdk.Dependency.optional(SIMPLEX_BRIDGE_ID, {
  description: {
    en_US:
      'Optional: chat and exchange files over SimpleX. Enable it in the Configure SimpleX action; 7.0.2:3 or later publishes the API key OpenClaw connects with.',
  },
  metadata: {
    icon: 'https://raw.githubusercontent.com/Start9-Community/simplex-websocket-bridge-startos/master/icon.svg',
    title: 'SimpleX Websocket Bridge',
  },
  versionRange: '>=7.0.2:3',
  kind: 'running',
  healthChecks: ['websocket'],
  enabled: async ({ effects }) =>
    !!(await simplexJson.read((c) => c.enabled).const(effects)),
})

const signalBridge = sdk.Dependency.optional(SIGNAL_BRIDGE_ID, {
  description: {
    en_US:
      'Optional: chat over Signal. Enable it in the Configure Signal action.',
  },
  metadata: {
    icon: 'https://raw.githubusercontent.com/Start9-Community/signal-messenger-bridge-startos/master/icon.svg',
    title: 'Signal Messenger Bridge',
  },
  versionRange: '>=0.101:2',
  kind: 'running',
  healthChecks: ['api'],
  enabled: async ({ effects }) =>
    !!(await signalJson.read((c) => c.enabled).const(effects)),
})

export const dependencies = sdk.Dependencies.of()
  .addDependency(ollama)
  .addDependency(vllm)
  .addDependency(llamaCpp)
  .addDependency(mapleProxy)
  .addDependency(simplexBridge)
  .addDependency(signalBridge)
