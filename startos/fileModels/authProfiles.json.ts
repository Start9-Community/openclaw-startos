import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

// Default agent ID - openclaw uses 'main' for the primary agent
export const defaultAgentId = 'main'

export const CLOUD_PROVIDER_KEY_ENV = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  google: 'GEMINI_API_KEY',
  xai: 'XAI_API_KEY',
  'ollama-cloud': 'OLLAMA_API_KEY',
} as const

export const defaultKeyProfile = (provider: string) => `${provider}:default`

export function providerToken(
  profiles: Record<string, AuthProfile>,
  provider: string,
): string | undefined {
  const profile = profiles[defaultKeyProfile(provider)]
  return profile?.type === 'token' && typeof profile.token === 'string'
    ? profile.token || undefined
    : undefined
}

// OpenClaw profile types
const tokenProfileShape = z.looseObject({
  type: z.literal('token'),
  provider: z.string(),
  token: z.string(),
})

const oauthProfileShape = z.looseObject({
  type: z.literal('oauth'),
  provider: z.string(),
  access: z.string(),
  refresh: z.string().optional(),
  expires: z.number().optional(),
})

const profileShape = z.union([tokenProfileShape, oauthProfileShape])

// The file has a top-level "profiles" key with "provider:label" entries
const shape = z.looseObject({
  profiles: z.any(),
})

// Not under `.openclaw/agents/<id>/agent/`: OpenClaw archives `auth-profiles.json`
// there as a retired credential source and refuses an owner with an empty store.
export const authProfilesJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: '.startos/auth-profiles.json' },
  shape,
)

// Type exports for use in actions
export type TokenProfile = {
  type: 'token'
  provider: string
  token: string
}

export type OAuthProfile = {
  type: 'oauth'
  provider: string
  access: string
  refresh?: string
  expires?: number
}

export type AuthProfile = TokenProfile | OAuthProfile

export type AuthProfilesFile = {
  profiles: Record<string, AuthProfile>
}
