import { mkdir } from 'fs/promises'
import { openclawJson } from '../fileModels/openclaw.json'
import { startCliConfigYaml } from '../fileModels/startCliConfig.yaml'
import { sdk } from '../sdk'

export const initializeService = sdk.setupOnInit(async (effects, kind) => {
  // Get the OS IP and set url to startos/config.yaml
  const osIp = await sdk.getOsIp(effects)
  const hostUrl = `https://${osIp}`

  await mkdir(sdk.volumes.main.subpath('.startos'), { recursive: true })

  await startCliConfigYaml.merge(effects, { host: hostUrl })

  // Ensure OpenClaw config has required values on disk (zod catches protect our reads,
  // but OpenClaw reads the JSON directly)
  await openclawJson.merge(effects, {
    gateway: {
      auth: { mode: 'password' },
      controlUi: {
        enabled: true,
        dangerouslyAllowHostHeaderOriginFallback: false,
      },
    },
    skills: {
      load: { extraDirs: ['/opt/skills'] },
    },
  })
})
