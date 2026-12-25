import { z } from 'zod'
import { createInteraction } from '../../interaction/create-interaction'
import { findComponent } from '../../interaction/find-component'
import { modalSubmission } from '../../interaction/modal-submission'
import { attachmentUploads, messageFiles } from '../../message/message-files'
import type { RestClient } from '../../rest/rest-client'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

const ChannelSchema = z.object({ guild_id: z.string().nullish() })
const MessageSchema = z.object({
  id: z.string(),
  author: z.object({ id: z.string() }),
  application_id: z.string().optional(),
  flags: z.int().optional(),
  components: z.unknown().default([]),
})
const CommandIndexSchema = z.object({
  application_commands: z.array(
    z.looseObject({
      id: z.string(),
      application_id: z.string(),
      version: z.string(),
      name: z.string(),
      type: z.int().default(1),
    }),
  ),
})

const ModalSchema = z.looseObject({
  id: z.string(),
  custom_id: z.string(),
  application: z.looseObject({ id: z.string() }),
  components: z.array(z.unknown()),
})

const BUTTON = 2
const MENU_ACTION_ITEM = 26
const CLICKABLE_TYPES: ReadonlySet<number> = new Set([BUTTON, MENU_ACTION_ITEM])
const COMMAND_TYPE = { CHAT_INPUT: 1, USER: 2, MESSAGE: 3 } as const
type CommandKind = keyof typeof COMMAND_TYPE

const commandKindName = (kind: CommandKind) => {
  switch (kind) {
    case 'CHAT_INPUT':
      return 'slash command'
    case 'USER':
      return 'user context menu command'
    case 'MESSAGE':
      return 'message context menu command'
  }
}
const STORE_NOTE =
  'Needs discord-cli gateway running for the same profile: Discord ties interactions to its Gateway session, and the result comes back through it.'

const location = {
  channel_id: snowflake('Channel'),
  guild_id: snowflake('Guild of the channel')
    .optional()
    .describe('Guild ID of the channel (snowflake); looked up when omitted'),
}

const guildIdOf = async (rest: RestClient, channelId: string, guildId: string | undefined) =>
  guildId ??
  ChannelSchema.parse(await rest.request('GET', `/channels/${channelId}`)).guild_id ??
  undefined

// Users cannot fetch a single message, so this asks for the one message around it.
const fetchMessage = async (rest: RestClient, channelId: string, messageId: string) => {
  const [message] = z
    .array(MessageSchema)
    .parse(
      await rest.request('GET', `/channels/${channelId}/messages`, {
        query: { around: messageId, limit: 1 },
      }),
    )
    .filter(({ id }) => id === messageId)
  if (!message) throw new Error(`Message ${messageId} is not in channel ${channelId}`)
  return message
}

const useComponent = async (
  rest: RestClient,
  store: Parameters<typeof createInteraction>[1],
  input: { channel_id: string; guild_id?: string; message_id: string; custom_id: string },
  data: (componentType: number) => Record<string, unknown>,
) => {
  const message = await fetchMessage(rest, input.channel_id, input.message_id)
  const component = findComponent(message.components, input.custom_id)
  if (!component) {
    throw new Error(
      `Message ${input.message_id} has no component with custom_id ${input.custom_id}`,
    )
  }
  return createInteraction(rest, store, {
    type: 3,
    applicationId: message.application_id ?? message.author.id,
    guildId: await guildIdOf(rest, input.channel_id, input.guild_id),
    channelId: input.channel_id,
    messageId: message.id,
    messageFlags: message.flags,
    data: { component_type: component.type, custom_id: input.custom_id, ...data(component.type) },
  })
}

const findCommand = async (
  rest: RestClient,
  input: { channel_id: string; name: string; application_id?: string },
  guildId: string | undefined,
  kind: CommandKind,
) => {
  // Apps the user installed to their own account answer everywhere, so their commands come from a second index.
  const indexes = await Promise.all([
    rest.request(
      'GET',
      guildId === undefined
        ? `/channels/${input.channel_id}/application-command-index`
        : `/guilds/${guildId}/application-command-index`,
    ),
    rest.request('GET', '/users/@me/application-command-index'),
  ])
  const commands = new Map(
    indexes
      .flatMap((index) => CommandIndexSchema.parse(index).application_commands)
      .map((command) => [command.id, command]),
  )
  const matches = [...commands.values()].filter(
    (command) =>
      command.name === input.name &&
      command.type === COMMAND_TYPE[kind] &&
      (input.application_id === undefined || command.application_id === input.application_id),
  )
  const [command] = matches
  if (!command) {
    throw new Error(`No ${commandKindName(kind)} named ${input.name} is available here`)
  }
  if (matches.length > 1) {
    throw new Error(
      `Several bots have a command named ${input.name}; pass application_id, one of ${matches.map(({ application_id }) => application_id).join(', ')}`,
    )
  }
  return command
}

const COMMAND_ROUTES = [
  'GET /channels/{channel_id}',
  'GET /guilds/{guild_id}/application-command-index',
  'GET /channels/{channel_id}/application-command-index',
  'GET /users/@me/application-command-index',
  'POST /interactions',
] as const

const commandInput = (optionsDescription: string) => ({
  ...location,
  name: z.string().min(1).max(32).describe('Command name, without the slash'),
  application_id: snowflake('Application')
    .optional()
    .describe(
      'Application ID (snowflake) of the bot, when several bots have a command of that name',
    ),
  options: z.array(z.record(z.string(), z.unknown())).optional().describe(optionsDescription),
})

const commandData = (
  command: Awaited<ReturnType<typeof findCommand>>,
  options: readonly Record<string, unknown>[] | undefined,
  attachments: ReturnType<typeof attachmentUploads>['attachments'] = [],
) => ({
  version: command.version,
  id: command.id,
  name: command.name,
  type: COMMAND_TYPE.CHAT_INPUT,
  options: options ?? [],
  application_command: command,
  attachments,
})

export const interactionTools = [
  defineTool({
    name: 'discord_click_button',
    toolset: 'interactions',
    command: ['interaction', 'click'],
    title: 'Click a button',
    description: `Click a button or an overflow menu item on a bot's message, as a person would in the client. It is named by its custom_id, from the message's components. When the bot answers with a modal, the result holds it; fill it in with discord_submit_modal. ${STORE_NOTE}`,
    profileTypes: USER_ONLY,
    access: 'write',
    routes: [
      'GET /channels/{channel_id}',
      'GET /channels/{channel_id}/messages',
      'POST /interactions',
    ],
    input: {
      ...location,
      message_id: snowflake('Message'),
      custom_id: z.string().min(1).max(100).describe('The custom_id of the button or menu item'),
    },
    run: (rest, input, context) =>
      useComponent(rest, context.gatewayStore(), input, (componentType) => {
        if (!CLICKABLE_TYPES.has(componentType)) {
          throw new Error(`${input.custom_id} is not a button; use discord_choose_select_options`)
        }
        return {}
      }),
  }),
  defineTool({
    name: 'discord_choose_select_options',
    toolset: 'interactions',
    command: ['interaction', 'select'],
    title: 'Choose in a select menu',
    description: `Choose values in a select menu on a bot's message. Values are the option values of a string select, or user, role or channel IDs for those selects. When the bot answers with a modal, the result holds it; fill it in with discord_submit_modal. ${STORE_NOTE}`,
    profileTypes: USER_ONLY,
    access: 'write',
    routes: [
      'GET /channels/{channel_id}',
      'GET /channels/{channel_id}/messages',
      'POST /interactions',
    ],
    input: {
      ...location,
      message_id: snowflake('Message'),
      custom_id: z.string().min(1).max(100).describe("The select menu's custom_id"),
      values: z.array(z.string()).max(25).describe('The values to choose'),
    },
    run: (rest, input, context) =>
      useComponent(rest, context.gatewayStore(), input, (componentType) => {
        if (CLICKABLE_TYPES.has(componentType)) {
          throw new Error(`${input.custom_id} is a button or menu item; use discord_click_button`)
        }
        return { values: input.values }
      }),
  }),
  defineTool({
    name: 'discord_run_slash_command',
    toolset: 'interactions',
    command: ['interaction', 'command'],
    title: 'Run a slash command',
    description: `Run a bot's slash command in a channel, as typing it in the client would, including commands of apps the user installed to their account. Options go in Discord's form, with subcommands as options of type 1 or 2 holding their own options. When the bot answers with a modal, the result holds it; fill it in with discord_submit_modal. ${STORE_NOTE}`,
    profileTypes: USER_ONLY,
    access: 'write',
    routes: COMMAND_ROUTES,
    input: {
      ...commandInput(
        'Options such as [{"name":"text","type":3,"value":"hi"}]; an attachment option (type 11) takes as its value the index of its file in files, counting from 0',
      ),
      files: messageFiles.describe(
        'Files for the attachment options of the command, up to 10, each given as text or a data URI',
      ),
    },
    run: async (rest, input, context) => {
      const store = context.gatewayStore()
      const guildId = await guildIdOf(rest, input.channel_id, input.guild_id)
      const command = await findCommand(rest, input, guildId, 'CHAT_INPUT')
      const { attachments, uploads } = attachmentUploads(input.files ?? [])
      return createInteraction(rest, store, {
        type: 2,
        applicationId: command.application_id,
        guildId,
        channelId: input.channel_id,
        data: commandData(command, input.options, attachments),
        files: uploads,
      })
    },
  }),
  defineTool({
    name: 'discord_run_context_menu_command',
    toolset: 'interactions',
    command: ['interaction', 'context-menu'],
    title: 'Run a context menu command',
    description: `Run a bot's command from the Apps menu of a user or a message, as right-clicking it in the client would. Give user_id for a user command or message_id for a message command. When the bot answers with a modal, the result holds it; fill it in with discord_submit_modal. ${STORE_NOTE}`,
    profileTypes: USER_ONLY,
    access: 'write',
    routes: COMMAND_ROUTES,
    input: {
      ...location,
      name: z.string().min(1).max(32).describe('Command name, as the Apps menu shows it'),
      application_id: commandInput('').application_id,
      user_id: snowflake('User').optional().describe('The user to run a user command on'),
      message_id: snowflake('Message')
        .optional()
        .describe('The message in channel_id to run a message command on'),
    },
    run: async (rest, input, context) => {
      if ((input.user_id === undefined) === (input.message_id === undefined)) {
        throw new Error('Give user_id for a user command or message_id for a message command.')
      }
      const store = context.gatewayStore()
      const guildId = await guildIdOf(rest, input.channel_id, input.guild_id)
      const kind = input.user_id === undefined ? 'MESSAGE' : 'USER'
      const command = await findCommand(rest, input, guildId, kind)
      return createInteraction(rest, store, {
        type: 2,
        applicationId: command.application_id,
        guildId,
        channelId: input.channel_id,
        data: {
          version: command.version,
          id: command.id,
          name: command.name,
          type: COMMAND_TYPE[kind],
          target_id: input.user_id ?? input.message_id,
          application_command: command,
          attachments: [],
        },
      })
    },
  }),
  defineTool({
    name: 'discord_autocomplete_command',
    toolset: 'interactions',
    command: ['interaction', 'autocomplete'],
    title: 'Get autocomplete choices',
    description: `Ask a bot for the choices it suggests while an option of its slash command is being typed. Pass the options typed so far, with focused: true on the one being typed and its partial text as a string value. Returns the choices; run the command with discord_run_slash_command. ${STORE_NOTE}`,
    profileTypes: USER_ONLY,
    access: 'write',
    routes: COMMAND_ROUTES,
    input: commandInput(
      'Options typed so far, such as [{"name":"city","type":3,"value":"Tok","focused":true}]',
    ),
    run: async (rest, input, context) => {
      const store = context.gatewayStore()
      const guildId = await guildIdOf(rest, input.channel_id, input.guild_id)
      const command = await findCommand(rest, input, guildId, 'CHAT_INPUT')
      return createInteraction(rest, store, {
        type: 4,
        applicationId: command.application_id,
        guildId,
        channelId: input.channel_id,
        data: commandData(command, input.options),
      })
    },
  }),
  defineTool({
    name: 'discord_submit_modal',
    toolset: 'interactions',
    command: ['interaction', 'submit-modal'],
    title: 'Submit a modal',
    description: `Fill in and submit the modal a bot last opened in a channel, after a button, select or slash command. Values are keyed by the custom_id of each input, from the modal's components: a string for a text input or radio group, a list for selects and checkbox groups, true or false for a checkbox, an RGB integer for a color picker. Inputs left out are sent empty. ${STORE_NOTE}`,
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['GET /channels/{channel_id}', 'POST /interactions'],
    input: {
      ...location,
      modal_custom_id: z
        .string()
        .min(1)
        .max(100)
        .optional()
        .describe("The modal's custom_id, to pick an older modal than the last one"),
      values: z
        .record(z.string(), z.union([z.string(), z.array(z.string()), z.boolean(), z.int()]))
        .default({})
        .describe('Answers by input custom_id, such as {"reason":"Spam","agree":true}'),
    },
    run: async (rest, input, context) => {
      const store = context.gatewayStore()
      const modal = store
        .events({ types: ['INTERACTION_MODAL_CREATE'], channelId: input.channel_id, limit: 50 })
        .events.map(({ data }) => ModalSchema.parse(data))
        .findLast(
          (candidate) =>
            input.modal_custom_id === undefined || candidate.custom_id === input.modal_custom_id,
        )
      if (!modal) {
        throw new Error(
          `No modal${input.modal_custom_id === undefined ? '' : ` ${input.modal_custom_id}`} was opened in channel ${input.channel_id} while the Gateway daemon was running`,
        )
      }
      return createInteraction(rest, store, {
        type: 5,
        applicationId: modal.application.id,
        guildId: await guildIdOf(rest, input.channel_id, input.guild_id),
        channelId: input.channel_id,
        data: {
          id: modal.id,
          custom_id: modal.custom_id,
          components: modalSubmission(modal.components, input.values),
        },
      })
    },
  }),
]
