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
/** Every route Userdoccers, the unofficial user API documentation, documents for Discord's own client. */
type Userdoccers = {
  source: { repository: string; commit: string }
  operations: { method: string; path: string; name: string; page: string; deprecated?: true }[]
}
/** The Userdoccers routes outside the spec that no tool sends, each in a reviewed group. */
type ClientApiScope = {
  source: { repository: string; commit: string }
  outOfScope: { title: string; reason: string; routes: string[] }[]
  undecided: { title: string; description: string; issue: number; routes: string[] }[]
}

const readOperations = async (file: string) =>
  JSON.parse(
    await readFile(new URL(`../../../../scripts/api-coverage/${file}`, import.meta.url), 'utf8'),
  )
const pinnedSpec: PinnedSpec = await readOperations('discord-api-operations.json')
const userdoccers: Userdoccers = await readOperations('userdoccers-operations.json')
const clientApiScope: ClientApiScope = await readOperations('client-api-scope.json')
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
  discord_edit_message: [{}, { files: [{ filename: 'x', text: 'x' }] }],
  discord_edit_webhook_message: [{}, { files: [{ filename: 'x', text: 'x' }] }],
  discord_edit_interaction_response: [{}, { files: [{ filename: 'x', text: 'x' }] }],
  discord_edit_interaction_followup: [{}, { files: [{ filename: 'x', text: 'x' }] }],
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
  // A DM, for the tools that check the type of the channel first.
  if (/^\/channels\/\d+$/.test(path)) return { type: 1 }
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
  // A single message, read before an edit that adds files.
  if (/\/messages\/(\d+|@original)$/.test(path)) return { attachments: [] }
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
// Userdoccers names path parameters after objects ({application_asset_key}), so tools and
// the spec are matched against it with the names left out.
const routeShape = (route: string) => route.replace(/\{[^}]+\}/g, '{}')

const specShapes = new Set(
  pinnedSpec.operations.map((operation) => routeShape(operationKey(operation))),
)
/** The Userdoccers routes that the spec leaves out. */
const clientRoutes = userdoccers.operations.filter(
  (operation) => !specShapes.has(routeShape(operationKey(operation))),
)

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

const toolsByShape = (tools: readonly DiscordTool[]) =>
  Map.groupBy(
    tools.flatMap((tool) => tool.routes.map((route) => ({ shape: routeShape(route), tool }))),
    ({ shape }) => shape,
  )

const renderCoverage = (
  { source, operations }: PinnedSpec,
  client: Userdoccers,
  scope: ClientApiScope,
  tools: readonly DiscordTool[],
  live: LiveRecords,
) => {
  const sentByTools = toolsByShape(tools)
  const verifiedByShape = new Map(
    Object.entries(live.routes).map(([route, { verified }]) => [routeShape(route), verified]),
  )
  const shapeOf = (operation: { method: string; path: string }) =>
    routeShape(operationKey(operation))
  const isCovered = (operation: { method: string; path: string }) =>
    sentByTools.has(shapeOf(operation))
  const toolCell = (operation: { method: string; path: string }) =>
    (sentByTools.get(shapeOf(operation)) ?? []).map(({ tool }) => `\`${tool.name}\``).join(', ')
  const liveCell = (operation: { method: string; path: string }) =>
    verifiedByShape.get(shapeOf(operation)) ?? ''
  const isLive = (operation: { method: string; path: string }) => liveCell(operation) !== ''
  const shapesInSpec = new Set(operations.map(shapeOf))
  const clientOperations = client.operations.filter(
    (operation) => !shapesInSpec.has(shapeOf(operation)),
  )
  const coveredClientOperations = clientOperations.filter(isCovered)
  const clientByKey = new Map(
    clientOperations.map((operation) => [operationKey(operation), operation]),
  )
  const routeTable = (routes: string[]) => [
    '| Method | Path | Operation |',
    '| --- | --- | --- |',
    ...routes.map((route) => {
      const operation = clientByKey.get(route)
      if (!operation) throw new Error(`${route} is not a client API route`)
      return `| ${operation.method} | \`${operation.path}\` | ${operation.name} |`
    }),
  ]
  const countRoutes = (groups: { routes: string[] }[]) =>
    groups.reduce((count, { routes }) => count + routes.length, 0)
  const areas = [...Map.groupBy(operations, ({ path }) => path.split('/')[1] ?? '').entries()]
  const specUrl = `https://github.com/${source.repository}/blob/${source.commit}/${source.path}`
  const clientUrl = `https://github.com/${client.source.repository}/tree/${client.source.commit}`
  const lines = [
    '# Discord API coverage',
    '',
    '<!-- Generated by packages/core/src/tools/api-coverage.test.ts. Update it with pnpm run coverage:docs. -->',
    '',
    `The curated MCP tools cover ${operations.filter(isCovered).length} of the ${operations.length} operations in Discord's OpenAPI spec, pinned at [\`${source.repository}@${source.commit.slice(0, 7)}\`](${specUrl}). The other operations are still reachable with \`discord_rest\` and \`discord-cli rest\`.`,
    '',
    `For user profiles, they also send ${coveredClientOperations.length} of the ${clientOperations.length} routes of Discord's own client that the spec leaves out. See [Client API](#client-api) for those routes and for the ones left out on purpose.`,
    '',
    'Tests run each tool against a fake REST client and compare the requests it sends with the routes listed here.',
    '',
    `The Live column dates the last time a tool sent the route to the live API and Discord answered with 2xx, as recorded in [\`live-verified.json\`](./live-verified.json) by \`pnpm run test:live\`. ${operations.filter(isLive).length} of the spec operations and ${coveredClientOperations.filter(isLive).length} of the client API routes below have been.`,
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
  lines.push(
    '',
    '## Client API',
    '',
    `[Userdoccers](${clientUrl}), the unofficial user API documentation, documents ${client.operations.length} routes of Discord's own client, of which ${clientOperations.length} are not in the OpenAPI spec. Discord does not support them for third parties and may change them without notice. Of those ${clientOperations.length}, the tools send ${coveredClientOperations.length}, ${countRoutes(scope.outOfScope)} are [out of scope](#out-of-scope) and ${countRoutes(scope.undecided)} are [not decided](#not-decided) yet. Paths and names are as Userdoccers writes them.`,
    '',
    '| Method | Path | Operation | Tools | Live |',
    '| --- | --- | --- | --- | --- |',
    ...coveredClientOperations.map(
      (operation) =>
        `| ${operation.method} | \`${operation.path}\` | ${operation.name} | ${toolCell(operation)} | ${liveCell(operation)} |`,
    ),
    '',
    '### Out of scope',
    '',
    'No tool is planned for these routes, for the reason given in each group. `discord_rest` can still send them.',
  )
  for (const { title, reason, routes } of scope.outOfScope) {
    lines.push('', `#### ${title}`, '', reason, '', ...routeTable(routes))
  }
  lines.push(
    '',
    '### Not decided',
    '',
    'Whether these routes get tools has not been decided. Each group links the issue where that will be decided.',
  )
  for (const { title, description, issue, routes } of scope.undecided) {
    lines.push(
      '',
      `#### ${title}`,
      '',
      `${description} Tracked in [#${issue}](https://github.com/otnc/discord-mcp-cli/issues/${issue}).`,
      '',
      ...routeTable(routes),
    )
  }
  return `${lines.join('\n')}\n`
}

describe('API coverage', () => {
  it('names only operations in the pinned spec or the Userdoccers routes outside it', () => {
    const inSpec = new Set(pinnedSpec.operations.map(operationKey))
    const clientShapes = new Set(clientRoutes.map((route) => routeShape(operationKey(route))))
    const unknown = allTools.flatMap((tool) =>
      tool.routes
        .filter((route) => !inSpec.has(route) && !clientShapes.has(routeShape(route)))
        .map((route) => `${tool.name} ${route}`),
    )
    expect(unknown).toEqual([])
  })

  it('pins the scope to the same Userdoccers commit as the routes', () => {
    expect(clientApiScope.source).toEqual(userdoccers.source)
  })

  it('lists each out-of-scope or undecided route once, and only client routes no tool sends', () => {
    const listed = [...clientApiScope.outOfScope, ...clientApiScope.undecided].flatMap(
      ({ routes }) => routes,
    )
    const clientKeys = new Set(clientRoutes.map(operationKey))
    const sentByTools = toolsByShape(allTools)
    expect(listed.filter((route, index) => listed.indexOf(route) !== index)).toEqual([])
    expect(listed.filter((route) => !clientKeys.has(route))).toEqual([])
    expect(listed.filter((route) => sentByTools.has(routeShape(route)))).toEqual([])
  })

  it('sends, rules out or leaves undecided every Userdoccers route outside the spec', () => {
    const listed = new Set(
      [...clientApiScope.outOfScope, ...clientApiScope.undecided].flatMap(({ routes }) => routes),
    )
    const sentByTools = toolsByShape(allTools)
    expect(
      clientRoutes
        .map(operationKey)
        .filter((route) => !listed.has(route) && !sentByTools.has(routeShape(route))),
    ).toEqual([])
  })

  it('dates the routes verified live and counts them', () => {
    const markdown = renderCoverage(pinnedSpec, userdoccers, clientApiScope, allTools, {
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
    await expect(
      renderCoverage(pinnedSpec, userdoccers, clientApiScope, allTools, liveRecords),
    ).toMatchFileSnapshot('../../../../docs/coverage.md')
  })
})
