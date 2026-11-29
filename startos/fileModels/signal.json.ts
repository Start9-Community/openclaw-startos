import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

// Whether the Signal Messenger Bridge integration is on. Separate from
// `openclaw.json`, which OpenClaw rewrites, so only the action toggles it.
const shape = z.looseObject({
  enabled: z.boolean().catch(false),
})

export const signalJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: '/signal.json' },
  shape,
)
