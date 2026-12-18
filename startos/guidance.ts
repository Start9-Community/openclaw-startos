import { T } from '@start9labs/start-sdk'
import { defaultAgentId } from './fileModels/authProfiles.json'
import { openclawJson } from './fileModels/openclaw.json'
import { pluginPolicyId } from './plugins'

// What the agent needs to know about where it runs reaches it through
// OpenClaw's bundled Agent Guidance plugin, which appends operator-managed
// files to the system prompt of the agents it lists. Nothing is written into
// a workspace: SOUL.md, IDENTITY.md, AGENTS.md and MEMORY.md are the owner's.
const GUIDANCE_PLUGIN = 'agent-guidance'
// Baked into the image, where the agent (running as `node`) cannot edit it.
const GUIDANCE_DIRECTORY = '/opt/startos/guidance'
const GUIDANCE_FILES = ['STARTOS.md']
// The plugin takes explicit ids only, and at most this many.
const MAX_AGENTS = 64

type GuidanceEntry = {
  enabled?: boolean
  hooks?: unknown
  config?: { directory?: unknown; agents?: unknown; append?: unknown }
}

/** Every agent the config names, in either roster form, plus the default one. */
function agentIds(agents: unknown): string[] {
  const { entries, list } = (agents ?? {}) as {
    entries?: unknown
    list?: unknown
  }
  const ids = new Set<string>([defaultAgentId])
  if (entries && typeof entries === 'object' && !Array.isArray(entries))
    for (const id of Object.keys(entries)) ids.add(id)
  if (Array.isArray(list))
    for (const agent of list)
      if (typeof agent?.id === 'string' && agent.id) ids.add(agent.id)
  return [...ids].slice(0, MAX_AGENTS)
}

/**
 * Point Agent Guidance at the package's file for every configured agent. Run
 * at each start, since the plugin lists agents by id and reads its files when
 * the gateway loads it: an agent added later is covered from the next start.
 *
 * Left alone when the owner has turned the plugin off, denied it, or pointed
 * it at a directory of their own (it takes only one).
 */
export async function ensureAgentGuidance(effects: T.Effects): Promise<void> {
  const cfg = await openclawJson.read((c) => c).once()
  const plugins = cfg?.plugins
  const entry = plugins?.entries?.[GUIDANCE_PLUGIN] as GuidanceEntry | undefined
  if (entry?.enabled === false) return
  if (plugins?.deny?.some((id) => pluginPolicyId(id) === GUIDANCE_PLUGIN))
    return
  const directory = entry?.config?.directory
  if (typeof directory === 'string' && directory !== GUIDANCE_DIRECTORY) return

  const wanted = {
    enabled: true,
    // The plugin's prompt hook needs both, though it reads no conversation.
    hooks: { allowConversationAccess: true, allowPromptModification: true },
    config: {
      directory: GUIDANCE_DIRECTORY,
      agents: agentIds(cfg?.agents),
      append: GUIDANCE_FILES,
    },
  }
  const allow = plugins?.allow
  // A restrictive allowlist has to name the plugin for it to load.
  const nextAllow =
    allow?.length && !allow.some((id) => pluginPolicyId(id) === GUIDANCE_PLUGIN)
      ? [...allow, GUIDANCE_PLUGIN]
      : undefined
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b)
  if (
    !nextAllow &&
    entry?.enabled === true &&
    same(entry.hooks, wanted.hooks) &&
    same(entry.config, wanted.config)
  )
    return

  await openclawJson.merge(effects, {
    plugins: {
      ...(nextAllow ? { allow: nextAllow } : {}),
      entries: { [GUIDANCE_PLUGIN]: wanted },
    },
  })
}

/** Package-downgrade path: an older image has no guidance directory to read. */
export async function removeAgentGuidance(effects: T.Effects): Promise<void> {
  await openclawJson.update(effects, (cfg) => {
    const entries = cfg?.plugins?.entries
    const entry = entries?.[GUIDANCE_PLUGIN] as GuidanceEntry | undefined
    if (!cfg || !entries || entry?.config?.directory !== GUIDANCE_DIRECTORY)
      return null
    const { [GUIDANCE_PLUGIN]: _, ...rest } = entries
    return { ...cfg, plugins: { ...cfg.plugins, entries: rest } }
  })
}
