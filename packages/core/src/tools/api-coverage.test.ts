import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { type LiveRecords, LiveRecordsSchema } from '../live/live-records'
import type { RequestOptions, RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import type { DiscordTool, ToolContext } from './define-tool'
import { routePattern } from './route-pattern'
import { INSIGHT_REPORTS } from './toolsets/guild-owner-tools'

type Operation = { method: string; path: string; operationId: string }
type PinnedSpec = {
  source: { repository: string; path: string; commit: string }
  operations: Operation[]
}
/** Routes of Discord's own client that the OpenAPI spec leaves out, as Userdoccers documents them. */
type ClientApi = {
  source: { repository: string; commit: string }
  operations: { method: string; path: string; name: string }[]
}

const readOperations = async (file: string) =>
  JSON.parse(
    await readFile(new URL(`../../../../scripts/api-coverage/${file}`, import.meta.url), 'utf8'),
  )
const pinnedSpec: PinnedSpec = await readOperations('discord-api-operations.json')
const clientApi: ClientApi = await readOperations('client-api-operations.json')
const liveRecords = LiveRecordsSchema.parse(
  JSON.parse(
    await readFile(new URL('../../../../docs/live-verified.json', import.meta.url), 'utf8'),
  ),
)

const ID = '123456789012345678'
// The first candidate a required field accepts becomes its sample value.
const SAMPLE_CANDIDATES = [
  ID,
  'x',
  1,
  true,
  '2030-01-01T00:00:00Z',
  'data:image/png;base64,iVBORw0KGgo=',
  'data:audio/mpeg;base64,SUQz',
  'data:text/csv;base64,MQ==',
  [ID, '223456789012345678'],
  [{}],
  [{ id: ID, position: 1 }],
  [{ id: ID }],
  [{ channel_id: ID, message_id: ID }],
  [{ type: 1, key: 'x', name: 'x', description: 'x' }],
  [],
  { appearance: { developerMode: true } },
  {},
]

// Inputs that make a tool take each of its routes, or that its run checks need, on top of the sample input.
const ROUTE_VARIANTS: Record<string, Record<string, unknown>[]> = {
  discord_create_command: [{}, { guild_id: ID }],
  discord_create_guild: [{}, { template_code: 'x' }],
  discord_get_guild_insights: INSIGHT_REPORTS.map((report) => ({ report })),
  discord_delete_command: [{}, { guild_id: ID }],
  discord_edit_application: [{}, { application_id: ID }],
  discord_edit_command: [{}, { guild_id: ID }],
  discord_get_application: [{}, { application_id: ID }],
  discord_get_command: [{}, { guild_id: ID }],
  discord_get_command_permissions: [{}, { command_id: ID }],
  discord_get_gateway: [{}, { shards: false }],
  discord_list_application_emojis: [{}, { emoji_id: ID }],
  discord_list_commands: [{}, { guild_id: ID }],
  discord_list_entitlements: [{}, { entitlement_id: ID }],
  discord_list_sku_subscriptions: [{}, { subscription_id: ID }],
  discord_set_commands: [{}, { guild_id: ID }],
  discord_add_invite_target_users: [{ user_ids: [ID] }, {}],
  discord_list_invite_target_users: [{}, { job_status: true }],
  discord_remove_invite_target_users: [{ user_ids: [ID] }, {}],
  discord_create_lobby_invite: [{}, { user_id: ID }],
  discord_get_provisional_token: [
    { external_user_id: 'x' },
    { external_auth_type: 'OIDC', external_auth_token: 'x', client_id: ID },
  ],
  discord_set_message_moderation_metadata: [{ lobby_id: ID }, { user_ids: [ID, ID] }],
  discord_unmerge_provisional_account: [
    { external_user_id: 'x' },
    { external_auth_type: 'OIDC', external_auth_token: 'x', client_id: ID },
  ],
  discord_get_guild_permissions: [{ target_type: 'member' }, { target_type: 'role' }],
  discord_get_sticker: [{}, { guild_id: ID }],
  discord_get_widget: [{}, { image_style: 'shield' }],
  discord_list_event_users: [{}, { exception_id: ID }],
  discord_list_sounds: [{}, { sound_id: ID }],
  discord_list_sticker_packs: [{}, { pack_id: ID }],
  discord_list_voice_regions: [{}, { guild_id: ID }],
  discord_clear_reactions: [{}, { emoji: 'x' }],
  discord_get_channel_permissions: [{ target_type: 'member' }, { target_type: 'role' }],
  discord_choose_select_options: [{ custom_id: 'menu' }, { custom_id: 'menu', guild_id: ID }],
  discord_click_button: [{}, { guild_id: ID }],
  discord_create_event: [{ channel_id: ID }],
  discord_create_group_dm: [{ recipients: [ID, '223456789012345678'] }],
  discord_create_thread: [{}, { message_id: ID }],
  discord_edit_bot_user: [{ username: 'helper' }],
  discord_edit_connection: [{ visibility: 1 }],
  discord_edit_member_voice: [{ mute: true }],
  discord_edit_profile: [{ global_name: 'x' }, { bio: 'x' }],
  discord_edit_guild_profile: [{ accent_color: 1 }],
  discord_set_event_interest: [{ interested: true }, { interested: false }],
  discord_answer_onboarding: [{}, { first_time: true }],
  discord_submit_join_request: [{ responses: [true] }],
  discord_withdraw_join_request: [{}, { restart: true }],
  discord_edit_stage_voice_state: [{}, { user_id: ID }],
  discord_get_voice_state: [{}, { user_id: ID }],
  discord_list_archived_threads: [{}, { private: true }],
  discord_list_invites: [{ channel_id: ID }, { guild_id: ID }],
  discord_list_webhooks: [{ channel_id: ID }, { guild_id: ID }],
  discord_autocomplete_command: [{}, { guild_id: ID }],
  discord_run_slash_command: [{}, { guild_id: ID }],
  discord_run_context_menu_command: [{ user_id: ID }, { guild_id: ID, message_id: ID }],
  discord_submit_modal: [{}, { guild_id: ID }],
}

// What the interaction tools read back: a message with the sample custom_id,
// a command with the sample name, a modal the bot opened, and the outcome of the interaction just sent.
const fakeResponse = (path: string, query: unknown) => {
  if (/^\/channels\/\d+$/.test(path)) return {}
  // A webhook read on its own, by ID or as the webhook profile's own path.
  if (path === '' || /^\/webhooks\/\d+$/.test(path)) return {}
  if (path.endsWith('/messages') && query !== undefined && 'around' in (query as object)) {
    return [
      {
        id: ID,
        author: { id: ID },
        components: [
          {
            type: 1,
            components: [
              { type: 2, custom_id: ID },
              { type: 3, custom_id: 'menu' },
            ],
          },
        ],
      },
    ]
  }
  if (path.endsWith('/application-command-index')) {
    return {
      application_commands: [1, 2, 3].map((type) => ({
        id: `${ID.slice(0, -1)}${type}`,
        application_id: ID,
        version: ID,
        name: ID,
        type,
      })),
    }
  }
  if (path.endsWith('/messages/search')) return { total_results: 0, messages: [] }
  if (path.endsWith('/member-verification')) {
    return { version: null, form_fields: [{ field_type: 'TERMS', label: 'Rules', required: true }] }
  }
  if (path === '/users/@me/messages/search/tabs') {
    return { tabs: { messages: { total_results: 0, messages: [] } } }
  }
  // A guild channel with messages, so marking the guild read has something to send.
  if (/^\/guilds\/\d+\/channels$/.test(path)) return [{ id: ID, last_message_id: ID }]
  return path.includes('/settings-proto/') ? { settings: '' } : []
}

const fakeContext = (sentNonces: string[]): ToolContext => ({
  gatewayStore: () => ({
    messages: () => ({ messages: [], cursor: 0 }),
    events: ({ types }) => ({
      events:
        types?.join() === 'INTERACTION_MODAL_CREATE'
          ? [
              {
                type: 'INTERACTION_MODAL_CREATE',
                received_at: '2026-12-01T00:00:00.000Z',
                data: {
                  id: ID,
                  custom_id: 'modal',
                  title: 'Modal',
                  application: { id: ID },
                  components: [],
                },
              },
            ]
          : sentNonces.map((nonce): { type: string; received_at: string; data: unknown } => ({
              type: 'INTERACTION_SUCCESS',
              received_at: '2026-12-01T00:00:00.000Z',
              data: { id: ID, nonce },
            })),
      cursor: 0,
    }),
    session: () => ({ session_id: 'session', status: 'connected' }),
  }),
})

const operationKey = ({ method, path }: { method: string; path: string }) => `${method} ${path}`

const sampleInput = (tool: DiscordTool) =>
  Object.fromEntries(
    Object.entries(tool.input)
      .filter(([, schema]) => !z.safeParse(schema, undefined).success)
      .map(([field, schema]) => {
        const enumOptions = schema instanceof z.ZodEnum ? schema.options : []
        const value = [...SAMPLE_CANDIDATES, ...enumOptions].find(
          (candidate) => z.safeParse(schema, candidate).success,
        )
        if (value === undefined) throw new Error(`No sample value for ${tool.name} ${field}`)
        return [field, value]
      }),
  )

// Webhook profile tools send paths relative to the webhook URL.
const sendsRelativeToWebhook = (tool: DiscordTool) => tool.profileTypes.includes('webhook')

const sentRequests = async (tool: DiscordTool) => {
  const sent: string[] = []
  const prefix = sendsRelativeToWebhook(tool) ? `/webhooks/${ID}/token` : ''
  const sentNonces: string[] = []
  const request = async (method: string, path: string, options?: RequestOptions) => {
    sent.push(`${method} ${prefix}${path}`)
    const nonce = z.object({ nonce: z.string() }).safeParse(options?.body)
    if (nonce.success) sentNonces.push(nonce.data.nonce)
    return fakeResponse(path, options?.query)
  }
  for (const variant of ROUTE_VARIANTS[tool.name] ?? [{}]) {
    const input = z.object(tool.input).parse({ ...sampleInput(tool), ...variant })
    await tool.run({ request } as unknown as RestClient, input, fakeContext(sentNonces))
  }
  return sent
}

const renderCoverage = (
  { source, operations }: PinnedSpec,
  client: ClientApi,
  tools: readonly DiscordTool[],
  live: LiveRecords,
) => {
  const toolsByRoute = new Map<string, string[]>()
  for (const tool of tools) {
    for (const route of tool.routes) {
      toolsByRoute.set(route, [...(toolsByRoute.get(route) ?? []), tool.name])
    }
  }
  const isCovered = (operation: Operation) => toolsByRoute.has(operationKey(operation))
  const toolCell = (operation: { method: string; path: string }) =>
    (toolsByRoute.get(operationKey(operation)) ?? []).map((name) => `\`${name}\``).join(', ')
  const liveCell = (operation: { method: string; path: string }) =>
    live.routes[operationKey(operation)]?.verified ?? ''
  const isLive = (operation: { method: string; path: string }) => liveCell(operation) !== ''
  const areas = [...Map.groupBy(operations, ({ path }) => path.split('/')[1] ?? '').entries()]
  const specUrl = `https://github.com/${source.repository}/blob/${source.commit}/${source.path}`
  const lines = [
    '# Discord API coverage',
    '',
    '<!-- Generated by packages/core/src/tools/api-coverage.test.ts. Update it with pnpm run coverage:docs. -->',
    '',
    `The curated MCP tools cover ${operations.filter(isCovered).length} of the ${operations.length} operations in Discord's OpenAPI spec, pinned at [\`${source.repository}@${source.commit.slice(0, 7)}\`](${specUrl}). The other operations are still reachable with \`discord_rest\` and \`discord-cli rest\`.`,
    '',
    'Tests run each tool against a fake REST client and compare the requests it sends with the routes listed here.',
    '',
    `The Live column dates the last time a tool sent the route to the live API and Discord answered with 2xx, as recorded in [\`live-verified.json\`](./live-verified.json) by \`pnpm run test:live\`. ${operations.filter(isLive).length} of the spec operations and ${client.operations.filter(isLive).length} of the client API routes below have been.`,
    '',
    '| Area | Covered |',
    '| --- | --- |',
    ...areas.map(
      ([area, areaOperations]) =>
        `| [\`/${area}\`](#${area}) | ${areaOperations.filter(isCovered).length} of ${areaOperations.length} |`,
    ),
  ]
  for (const [area, areaOperations] of areas) {
    lines.push(
      '',
      `## ${area}`,
      '',
      '| Method | Path | Operation | Tools | Live |',
      '| --- | --- | --- | --- | --- |',
    )
    for (const operation of areaOperations) {
      lines.push(
        `| ${operation.method} | \`${operation.path}\` | ${operation.operationId} | ${toolCell(operation)} | ${liveCell(operation)} |`,
      )
    }
  }
  const clientUrl = `https://github.com/${client.source.repository}/tree/${client.source.commit}`
  lines.push(
    '',
    '## Client API',
    '',
    `These routes of Discord's own client are not in the OpenAPI spec. Their shapes come from [Userdoccers](${clientUrl}), the unofficial user API documentation. Discord does not support them for third parties and may change them without notice.`,
    '',
    '| Method | Path | Operation | Tools | Live |',
    '| --- | --- | --- | --- | --- |',
    ...client.operations.map(
      (operation) =>
        `| ${operation.method} | \`${operation.path}\` | ${operation.name} | ${toolCell(operation)} | ${liveCell(operation)} |`,
    ),
  )
  return `${lines.join('\n')}\n`
}

describe('API coverage', () => {
  it('lists only client API routes that a tool sends and the spec leaves out', () => {
    const inSpec = new Set(pinnedSpec.operations.map(operationKey))
    const sentByTools = new Set<string>(allTools.flatMap((tool) => tool.routes))
    expect(
      clientApi.operations
        .map(operationKey)
        .filter((route) => inSpec.has(route) || !sentByTools.has(route)),
    ).toEqual([])
  })

  it('names only operations in the pinned spec or the client API list', () => {
    const known = new Set([...pinnedSpec.operations, ...clientApi.operations].map(operationKey))
    const unknown = allTools.flatMap((tool) =>
      tool.routes.filter((route) => !known.has(route)).map((route) => `${tool.name} ${route}`),
    )
    expect(unknown).toEqual([])
  })

  it('dates the routes verified live and counts them', () => {
    const markdown = renderCoverage(pinnedSpec, clientApi, allTools, {
      routes: {
        'GET /users/@me': {
          tool: 'discord_get_current_user',
          profile: 'bot',
          verified: '2026-12-03',
        },
      },
    })
    expect(markdown).toContain(
      '| GET | `/users/@me` | get_my_user | `discord_get_current_user` | 2026-12-03 |',
    )
    expect(markdown).toContain('1 of the spec operations and 0 of the client API routes')
  })

  it('records in docs/live-verified.json only routes their tool declares', () => {
    const routesByTool = new Map<string, readonly string[]>(
      allTools.map((tool) => [tool.name, tool.routes]),
    )
    expect(
      Object.entries(liveRecords.routes)
        .filter(([route, { tool }]) => !routesByTool.get(tool)?.includes(route))
        .map(([route, { tool }]) => `${tool} ${route}`),
    ).toEqual([])
  })

  it.each(allTools.map((tool) => [tool.name, tool] as const))(
    '%s sends exactly the routes it declares',
    async (_, tool) => {
      const sent = await sentRequests(tool)
      const patterns = tool.routes.map((route) => [route, routePattern(route)] as const)
      expect(
        sent.filter((request) => !patterns.some(([, pattern]) => pattern.test(request))),
      ).toEqual([])
      expect(
        patterns
          .filter(([, pattern]) => !sent.some((request) => pattern.test(request)))
          .map(([route]) => route),
      ).toEqual([])
    },
  )

  it('matches docs/coverage.md', async () => {
    await expect(renderCoverage(pinnedSpec, clientApi, allTools, liveRecords)).toMatchFileSnapshot(
      '../../../../docs/coverage.md',
    )
  })
})
