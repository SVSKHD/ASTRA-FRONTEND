import { ApiError, aureon, must, useMockAdapters, type Schemas, type paths } from '@/api/client'

/**
 * Aureon plugin registry (/api/v1/plugins, Phase 2). Reads are open to any signed-in user
 * (usage is owner-scoped; admins see everyone's); a lifecycle transition is admin + CSRF and
 * audited by Aureon. Every type here comes from the backend's OpenAPI schema.
 *
 * Mock mode has no registry: reads answer null ("not connected") and writes refuse. Nothing is
 * invented on the client.
 */
export type Plugin = Schemas['PluginOut']
export type PluginPage = Schemas['Page_PluginOut_']
export type PluginDetail = Schemas['PluginDetailOut']
export type PluginVersion = Schemas['PluginVersionBrief']
export type PluginVersionDetail = Schemas['PluginVersionDetailOut']
export type DiscoveryMatch = Schemas['DiscoveryMatchOut']
export type PluginUsage = Schemas['PluginUsageOut']
export type Lifecycle = Schemas['Lifecycle']
export type LifecycleChange = Schemas['LifecycleIn']

export type PluginListQuery = NonNullable<paths['/api/v1/plugins']['get']['parameters']['query']>
export type DiscoverQuery = NonNullable<paths['/api/v1/plugins/discover']['get']['parameters']['query']>

export interface PluginsService {
  /** GET /api/v1/plugins: filter by capability (exact or dot-prefix), category, lifecycle. */
  list(query?: PluginListQuery, signal?: AbortSignal): Promise<PluginPage | null>
  /** GET /api/v1/plugins/{plugin_id} */
  get(pluginId: string, signal?: AbortSignal): Promise<PluginDetail | null>
  /** GET /api/v1/plugins/{plugin_id}/versions */
  versions(pluginId: string, signal?: AbortSignal): Promise<PluginVersion[] | null>
  /** GET /api/v1/plugins/{plugin_id}/versions/{version} (revoked versions stay readable) */
  version(pluginId: string, version: string, signal?: AbortSignal): Promise<PluginVersionDetail | null>
  /** GET /api/v1/plugins/discover: deterministic matching, no AI. */
  discover(query?: DiscoverQuery, signal?: AbortSignal): Promise<DiscoveryMatch[] | null>
  /** GET /api/v1/plugins/usage */
  usage(pluginId?: string, signal?: AbortSignal): Promise<PluginUsage[] | null>
  /** POST /api/v1/plugins/{plugin_id}/versions/{version}/lifecycle (admin; audited). */
  transition(pluginId: string, version: string, change: LifecycleChange): Promise<PluginVersionDetail>
}

const live: PluginsService = {
  list: async (query, signal) => must(await aureon.GET('/api/v1/plugins', { params: { query }, signal })),
  get: async (pluginId, signal) =>
    must(await aureon.GET('/api/v1/plugins/{plugin_id}', { params: { path: { plugin_id: pluginId } }, signal })),
  versions: async (pluginId, signal) =>
    must(await aureon.GET('/api/v1/plugins/{plugin_id}/versions', { params: { path: { plugin_id: pluginId } }, signal })),
  version: async (pluginId, version, signal) =>
    must(
      await aureon.GET('/api/v1/plugins/{plugin_id}/versions/{version}', {
        params: { path: { plugin_id: pluginId, version } },
        signal,
      }),
    ),
  discover: async (query, signal) => must(await aureon.GET('/api/v1/plugins/discover', { params: { query }, signal })),
  usage: async (pluginId, signal) =>
    must(await aureon.GET('/api/v1/plugins/usage', { params: { query: pluginId ? { plugin_id: pluginId } : undefined }, signal })),
  transition: async (pluginId, version, change) =>
    must(
      await aureon.POST('/api/v1/plugins/{plugin_id}/versions/{version}/lifecycle', {
        params: { path: { plugin_id: pluginId, version } },
        body: change,
      }),
    ),
}

/** Raised by write calls when there is no Aureon to send them to. */
export const notConnected = () => new ApiError(0, 'Not connected to Aureon', 'not_connected')

const none = async () => null
const mock: PluginsService = {
  list: none,
  get: none,
  versions: none,
  version: none,
  discover: none,
  usage: none,
  transition: async () => {
    throw notConnected()
  },
}

export const pluginsService: PluginsService = useMockAdapters() ? mock : live
