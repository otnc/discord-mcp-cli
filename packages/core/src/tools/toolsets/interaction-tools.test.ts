import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { createGatewayStoreReader } from '../../gateway-store/create-gateway-store-reader'
import { createGatewayStoreWriter } from '../../gateway-store/create-gateway-store-writer'
import type { RestClient } from '../../rest/rest-client'
import type { DiscordTool } from '../define-tool'
import { interactionTools } from './interaction-tools'

const AT = '2026-12-01T00:00:00.000Z'
const CHANNEL = '123456789012345678'
const GUILD = '223456789012345678'
const MESSAGE = '323456789012345678'
const BOT = '423456789012345678'
const OTHER_BOT = '523456789012345678'

const botMessage = {
  id: MESSAGE,
  author: { id: BOT },
  flags: 0,
  components: [
    {
      type: 1,
      components: [
        { type: 2, custom_id: 'confirm' },
        { type: 3, custom_id: 'menu' },
      ],
    },
  ],
}
const command = (applicationId: string) => ({
  id: `${applicationId.slice(0, 17)}9`,
  application_id: applicationId,
  version: '1',
  name: 'roll',
  type: 1,
})

type Dispatch = { t: string; d: Record<string, unknown> }

/**
 * Runs a tool against fake REST answers, after the daemon stored `earlier`.
 * Every interaction it sends succeeds, unless `outcome` answers otherwise.
 */
const run = async (
  name: string,
  input: Record<string, unknown>,
  answers: Record<string, unknown>,
  {
    earlier = [],
    outcome = (nonce) => ({ t: 'INTERACTION_SUCCESS', d: { id: '9', nonce } }),
  }: { earlier?: Dispatch[]; outcome?: (nonce: string) => Dispatch } = {},
) => {
  const db = new DatabaseSync(':memory:')
  const writer = createGatewayStoreWriter(db)
  writer.record({ t: 'READY', s: 1, d: { session_id: 'session-1', user: { id: '1' } } }, AT)
  writer.setStatus('connected', new Date().toISOString())
  for (const event of earlier) writer.record({ ...event, s: 2 }, AT)
  const allAnswers: Record<string, unknown> = {
    'GET /users/@me/application-command-index': { application_commands: [] },
    ...answers,
  }
  const request = vi.fn(
    async (method: string, path: string, options?: { body?: unknown; files?: unknown }) => {
      if (path === '/interactions') {
        const { nonce } = z.object({ nonce: z.string() }).parse(options?.body)
        writer.record({ ...outcome(nonce), s: 3 }, AT)
        return undefined
      }
      if (!(`${method} ${path}` in allAnswers)) throw new Error(`Unexpected ${method} ${path}`)
      return allAnswers[`${method} ${path}`]
    },
  )
  const tool: DiscordTool | undefined = interactionTools.find(
    (candidate) => candidate.name === name,
  )
  if (!tool) throw new Error(`No tool ${name}`)
  const result = await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input),
    { gatewayStore: () => createGatewayStoreReader(db) },
  )
  const sent = request.mock.calls.find(([, path]) => path === '/interactions')?.[2]
  return { result, interaction: sent?.body, files: sent?.files }
}

const messageAnswers = {
  [`GET /channels/${CHANNEL}/messages`]: [botMessage],
  [`GET /channels/${CHANNEL}`]: { id: CHANNEL, guild_id: GUILD },
}

describe('interaction tools', () => {
  it('clicks a button as the bot that wrote the message, in the guild of its channel', async () => {
    const { result, interaction } = await run(
      'discord_click_button',
      { channel_id: CHANNEL, message_id: MESSAGE, custom_id: 'confirm' },
      messageAnswers,
    )
    expect(result).toEqual({ outcome: 'succeeded', interaction_id: '9' })
    expect(interaction).toMatchObject({
      type: 3,
      application_id: BOT,
      guild_id: GUILD,
      channel_id: CHANNEL,
      message_id: MESSAGE,
      message_flags: 0,
      data: { component_type: 2, custom_id: 'confirm' },
    })
  })

  it('names the application of a message sent through an interaction', async () => {
    const { interaction } = await run(
      'discord_click_button',
      { channel_id: CHANNEL, guild_id: GUILD, message_id: MESSAGE, custom_id: 'confirm' },
      {
        [`GET /channels/${CHANNEL}/messages`]: [{ ...botMessage, application_id: OTHER_BOT }],
      },
    )
    expect(interaction).toMatchObject({ application_id: OTHER_BOT, guild_id: GUILD })
  })

  it('chooses select menu values', async () => {
    const { interaction } = await run(
      'discord_choose_select_options',
      { channel_id: CHANNEL, message_id: MESSAGE, custom_id: 'menu', values: ['a', 'b'] },
      messageAnswers,
    )
    expect(interaction).toMatchObject({
      data: { component_type: 3, custom_id: 'menu', values: ['a', 'b'] },
    })
  })

  it.each([
    ['discord_click_button', { custom_id: 'menu' }, /menu is not a button/],
    ['discord_choose_select_options', { custom_id: 'confirm', values: [] }, /confirm is a button/],
    ['discord_click_button', { custom_id: 'missing' }, /no component with custom_id missing/],
  ])('%s refuses the wrong component: %o', async (name, fields, error) => {
    await expect(
      run(name, { channel_id: CHANNEL, message_id: MESSAGE, ...fields }, messageAnswers),
    ).rejects.toThrow(error)
  })

  it('refuses a message that is not in the channel', async () => {
    await expect(
      run(
        'discord_click_button',
        { channel_id: CHANNEL, message_id: MESSAGE, custom_id: 'confirm' },
        { [`GET /channels/${CHANNEL}/messages`]: [{ ...botMessage, id: '1' }] },
      ),
    ).rejects.toThrow(`Message ${MESSAGE} is not in channel ${CHANNEL}`)
  })

  it('runs a slash command found in the guild command index', async () => {
    const { interaction } = await run(
      'discord_run_slash_command',
      {
        channel_id: CHANNEL,
        guild_id: GUILD,
        name: 'roll',
        options: [{ name: 'sides', type: 4, value: 6 }],
      },
      {
        // A user context menu command of the same name is not a slash command.
        [`GET /guilds/${GUILD}/application-command-index`]: {
          application_commands: [{ ...command(OTHER_BOT), type: 2 }, command(BOT)],
        },
      },
    )
    expect(interaction).toMatchObject({
      type: 2,
      application_id: BOT,
      guild_id: GUILD,
      channel_id: CHANNEL,
      data: {
        version: '1',
        id: command(BOT).id,
        name: 'roll',
        type: 1,
        options: [{ name: 'sides', type: 4, value: 6 }],
        application_command: command(BOT),
        attachments: [],
      },
    })
  })

  it('uploads the files of attachment options, numbered as the options refer to them', async () => {
    const { interaction, files } = await run(
      'discord_run_slash_command',
      {
        channel_id: CHANNEL,
        guild_id: GUILD,
        name: 'roll',
        options: [{ name: 'image', type: 11, value: 0 }],
        files: [{ filename: 'cat.png', data: 'data:image/png;base64,iVBORw0KGgo=' }],
      },
      {
        [`GET /guilds/${GUILD}/application-command-index`]: {
          application_commands: [command(BOT)],
        },
      },
    )
    expect(interaction).toMatchObject({
      data: {
        options: [{ name: 'image', type: 11, value: 0 }],
        attachments: [{ id: 0, filename: 'cat.png' }],
      },
    })
    expect(files).toEqual([{ name: 'cat.png', data: expect.any(Blob) }])
  })

  it.each([
    ['user', { user_id: OTHER_BOT }, 2, OTHER_BOT],
    ['message', { message_id: MESSAGE }, 3, MESSAGE],
  ])('runs a %s context menu command on its target', async (_, target, type, targetId) => {
    const { interaction } = await run(
      'discord_run_context_menu_command',
      { channel_id: CHANNEL, guild_id: GUILD, name: 'roll', ...target },
      {
        // Commands of every type share the name, so the type picks the command.
        [`GET /guilds/${GUILD}/application-command-index`]: {
          application_commands: [1, 2, 3].map((commandType) => ({
            ...command(BOT),
            id: `${BOT.slice(0, 17)}${commandType}`,
            type: commandType,
          })),
        },
      },
    )
    expect(interaction).toMatchObject({
      type: 2,
      application_id: BOT,
      data: { id: `${BOT.slice(0, 17)}${type}`, type, target_id: targetId, name: 'roll' },
    })
  })

  it.each([
    ['neither target', {}],
    ['both targets', { user_id: BOT, message_id: MESSAGE }],
  ])('refuses a context menu command with %s', async (_, target) => {
    await expect(
      run(
        'discord_run_context_menu_command',
        { channel_id: CHANNEL, guild_id: GUILD, name: 'roll', ...target },
        {},
      ),
    ).rejects.toThrow('Give user_id for a user command or message_id for a message command.')
  })

  it('names the kind of command it could not find', async () => {
    await expect(
      run(
        'discord_run_context_menu_command',
        { channel_id: CHANNEL, guild_id: GUILD, name: 'roll', user_id: BOT },
        {
          [`GET /guilds/${GUILD}/application-command-index`]: {
            application_commands: [command(BOT)],
          },
        },
      ),
    ).rejects.toThrow('No user context menu command named roll is available here')
  })

  it('looks a command up in the channel index for a DM', async () => {
    const { interaction } = await run(
      'discord_run_slash_command',
      { channel_id: CHANNEL, name: 'roll' },
      {
        [`GET /channels/${CHANNEL}`]: { id: CHANNEL, guild_id: null },
        [`GET /channels/${CHANNEL}/application-command-index`]: {
          application_commands: [command(BOT)],
        },
      },
    )
    expect(interaction).toMatchObject({ application_id: BOT, data: { options: [] } })
    expect(interaction).not.toHaveProperty('guild_id', expect.anything())
  })

  it('asks for application_id when several bots have the command, and uses it', async () => {
    const answers = {
      [`GET /guilds/${GUILD}/application-command-index`]: {
        application_commands: [command(BOT), command(OTHER_BOT)],
      },
    }
    const input = { channel_id: CHANNEL, guild_id: GUILD, name: 'roll' }
    await expect(run('discord_run_slash_command', input, answers)).rejects.toThrow(
      `pass application_id, one of ${BOT}, ${OTHER_BOT}`,
    )
    const { interaction } = await run(
      'discord_run_slash_command',
      { ...input, application_id: OTHER_BOT },
      answers,
    )
    expect(interaction).toMatchObject({ application_id: OTHER_BOT })
  })

  it('refuses a command name no bot has here', async () => {
    await expect(
      run(
        'discord_run_slash_command',
        { channel_id: CHANNEL, guild_id: GUILD, name: 'nope' },
        {
          [`GET /guilds/${GUILD}/application-command-index`]: {
            application_commands: [command(BOT)],
          },
        },
      ),
    ).rejects.toThrow('No slash command named nope is available here')
  })

  it('runs a command of an app the user installed, listed once though both indexes have it', async () => {
    const { interaction } = await run(
      'discord_run_slash_command',
      { channel_id: CHANNEL, guild_id: GUILD, name: 'roll' },
      {
        [`GET /guilds/${GUILD}/application-command-index`]: {
          application_commands: [command(BOT)],
        },
        'GET /users/@me/application-command-index': {
          application_commands: [command(BOT)],
        },
      },
    )
    expect(interaction).toMatchObject({ type: 2, application_id: BOT })
  })

  it('finds a command only the user index has', async () => {
    const { interaction } = await run(
      'discord_run_slash_command',
      { channel_id: CHANNEL, guild_id: GUILD, name: 'roll' },
      {
        [`GET /guilds/${GUILD}/application-command-index`]: { application_commands: [] },
        'GET /users/@me/application-command-index': {
          application_commands: [command(OTHER_BOT)],
        },
      },
    )
    expect(interaction).toMatchObject({ application_id: OTHER_BOT })
  })

  it('returns the choices the bot suggests for the focused option', async () => {
    const options = [{ name: 'city', type: 3, value: 'Tok', focused: true }]
    const choices = [{ name: 'Tokyo', value: 'tokyo' }]
    const { result, interaction } = await run(
      'discord_autocomplete_command',
      { channel_id: CHANNEL, guild_id: GUILD, name: 'roll', options },
      {
        [`GET /guilds/${GUILD}/application-command-index`]: {
          application_commands: [command(BOT)],
        },
      },
      {
        outcome: (nonce) => ({
          t: 'APPLICATION_COMMAND_AUTOCOMPLETE_RESPONSE',
          d: { choices, nonce },
        }),
      },
    )
    expect(interaction).toMatchObject({ type: 4, application_id: BOT, data: { options } })
    expect(result).toEqual({ outcome: 'succeeded', choices })
  })

  describe('submitting a modal', () => {
    const modal = (id: string, customId: string, channelId = CHANNEL) => ({
      t: 'INTERACTION_MODAL_CREATE',
      d: {
        id,
        channel_id: channelId,
        custom_id: customId,
        title: 'Report',
        application: { id: BOT },
        components: [{ type: 18, id: 1, component: { type: 4, id: 2, custom_id: 'reason' } }],
      },
    })
    const where = { channel_id: CHANNEL, guild_id: GUILD }

    it('answers the last modal opened in the channel', async () => {
      const { interaction } = await run(
        'discord_submit_modal',
        { ...where, values: { reason: 'Spam' } },
        {},
        {
          earlier: [modal('700', 'old'), modal('701', 'report'), modal('702', 'other', '1')],
        },
      )
      expect(interaction).toMatchObject({
        type: 5,
        application_id: BOT,
        guild_id: GUILD,
        channel_id: CHANNEL,
        data: {
          id: '701',
          custom_id: 'report',
          components: [
            { type: 18, id: 1, component: { type: 4, id: 2, custom_id: 'reason', value: 'Spam' } },
          ],
        },
      })
    })

    it('answers an older modal named by its custom_id', async () => {
      const { interaction } = await run(
        'discord_submit_modal',
        { ...where, modal_custom_id: 'old' },
        {},
        { earlier: [modal('700', 'old'), modal('701', 'report')] },
      )
      expect(interaction).toMatchObject({ data: { id: '700', custom_id: 'old' } })
    })

    it('refuses when no modal was opened in the channel', async () => {
      await expect(
        run('discord_submit_modal', where, {}, { earlier: [modal('702', 'other', '1')] }),
      ).rejects.toThrow(`No modal was opened in channel ${CHANNEL}`)
    })
  })
})
