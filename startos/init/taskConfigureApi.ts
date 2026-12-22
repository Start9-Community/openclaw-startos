import { sdk } from '../sdk'
import { authProfilesJson } from '../fileModels/authProfiles.json'
import { modelRefs, openclawJson } from '../fileModels/openclaw.json'
import { configureApiCredentials } from '../actions/configureApiCredentials'
import { hasConfiguredModel } from '../localBackends'
import { i18n } from '../i18n'
import { manifest } from '../manifest'

export const taskConfigureApi = sdk.setupOnInit(async (effects, kind) => {
  const cfg = await openclawJson
    .read()
    .once()
    .catch(() => null)
  const profiles = (await authProfilesJson.read((p) => p.profiles).once()) ?? {}
  const configured = await hasConfiguredModel(
    effects,
    modelRefs(cfg?.agents?.defaults?.model),
    cfg?.models?.providers ?? {},
    profiles,
  )
  if (configured === null) {
    console.warn('Could not read OpenClaw provider authentication status')
    return
  }
  if (configured) {
    // StartOS keeps a task until its action runs. Clear one an earlier init
    // raised for a service that has a provider after all.
    await sdk.action.clearTask(
      effects,
      `${manifest.id}:${configureApiCredentials.id}`,
    )
    return
  }
  await sdk.action.createOwnTask(effects, configureApiCredentials, 'critical', {
    reason: i18n('Configure your AI provider credentials to use OpenClaw'),
  })
})
