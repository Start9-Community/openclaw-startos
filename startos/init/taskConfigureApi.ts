import { sdk } from '../sdk'
import { authProfilesJson } from '../fileModels/authProfiles.json'
import { modelRefs, openclawJson } from '../fileModels/openclaw.json'
import { configureApiCredentials } from '../actions/configureApiCredentials'
import { isLocalBackend } from '../localBackends'
import { i18n } from '../i18n'

// The task is for a service with no usable AI provider. A stored key is one
// sign of a provider. The other is a primary model served by another StartOS
// package, which needs an entry in openclaw.json and no key of OpenClaw's own:
// Ollama takes none, vLLM and llama.cpp publish theirs, and Maple Proxy spends
// the one set there. Looking only for a stored key raised the task again at
// every update of a service set up that way.
async function hasProvider(): Promise<boolean> {
  const hasCredentials = await authProfilesJson
    .read((p) => Object.keys(p?.profiles ?? {}).length > 0)
    .once()
  if (hasCredentials) return true

  const cfg = await openclawJson
    .read((c) => c)
    .once()
    .catch(() => null)
  const provider = modelRefs(cfg?.agents?.defaults?.model).primary?.split(
    '/',
  )[0]
  return (
    !!provider &&
    isLocalBackend(provider) &&
    !!cfg?.models?.providers?.[provider]?.baseUrl
  )
}

export const taskConfigureApi = sdk.setupOnInit(async (effects, kind) => {
  if (!(await hasProvider())) {
    await sdk.action.createOwnTask(
      effects,
      configureApiCredentials,
      'critical',
      {
        reason: i18n('Configure your AI provider credentials to use OpenClaw'),
      },
    )
  }
})
