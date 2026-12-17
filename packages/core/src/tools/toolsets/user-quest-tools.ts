import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

/** The quest card in the gift inventory, where the client accepts and claims quests. */
const QUEST_INVENTORY_CARD = 2
const PLATFORMS = { cross_platform: 0, xbox: 1, playstation: 2 } as const

/** The places a quest is shown that Discord lets a user dismiss it from, as Userdoccers lists them. */
const DISMISSIBLE_AREAS = {
  settings_badge: 0,
  quest_bar: 1,
  active_now: 4,
  live_stream: 5,
  quest_bar_v2: 10,
  quest_bar_mobile: 13,
} as const
type DismissibleArea = keyof typeof DISMISSIBLE_AREAS

const quest = { quest_id: snowflake('Quest') }

export const userQuestTools = [
  defineTool({
    name: 'discord_list_quests',
    toolset: 'user-quests',
    command: ['quest', 'list'],
    title: 'List quests',
    description:
      'List the quests offered to you, with their tasks, rewards, and your progress on each.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /quests/@me'],
    input: {},
    run: (rest) => rest.request('GET', '/quests/@me'),
  }),
  defineTool({
    name: 'discord_get_quest',
    toolset: 'user-quests',
    command: ['quest', 'get'],
    title: 'Get a quest',
    description:
      'Get the configuration of an active quest: its game, tasks, rewards and dates. Unlike discord_list_quests, it does not include your progress.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /quests/{quest_id}'],
    input: quest,
    run: (rest, { quest_id }) => rest.request('GET', `/quests/${quest_id}`),
  }),
  defineTool({
    name: 'discord_list_claimed_quests',
    toolset: 'user-quests',
    command: ['quest', 'claimed'],
    title: 'List claimed quests',
    description: 'List the quests whose rewards you have claimed.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /quests/@me/claimed'],
    input: {},
    run: (rest) => rest.request('GET', '/quests/@me/claimed'),
  }),
  defineTool({
    name: 'discord_get_quest_reward_code',
    toolset: 'user-quests',
    command: ['quest', 'reward-code'],
    title: 'Get a quest reward code',
    description:
      'Get the code of a claimed quest reward that comes as a code, such as an in-game item.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /quests/{quest_id}/reward-code'],
    input: quest,
    run: (rest, { quest_id }) => rest.request('GET', `/quests/${quest_id}/reward-code`),
  }),
  defineTool({
    name: 'discord_dismiss_quest',
    toolset: 'user-quests',
    command: ['quest', 'dismiss'],
    title: 'Dismiss a quest',
    description:
      'Stop showing a quest in the places of the client you choose, by default every place it can be dismissed from. Returns your status on the quest. A person confirms it first.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /quests/{quest_id}/dismissible-content/{quest_content_type}/dismiss'],
    input: {
      ...quest,
      areas: z
        .array(z.enum(Object.keys(DISMISSIBLE_AREAS) as [DismissibleArea, ...DismissibleArea[]]))
        .min(1)
        .optional()
        .describe(
          'Where to stop showing it: settings_badge (User Settings), quest_bar, quest_bar_v2 and quest_bar_mobile (the quest bar in each client design), active_now (the Active Now page) or live_stream (while watching a stream). Default: all of them',
        ),
    },
    confirmation: ({ quest_id, areas }) =>
      `Stop showing quest ${quest_id} ${areas === undefined ? 'everywhere it can be dismissed' : `in ${areas.join(', ')}`}?`,
    // One request per area, in turn. Each answer is the whole status, so the last one is current.
    run: async (
      rest,
      { quest_id, areas = Object.keys(DISMISSIBLE_AREAS) as DismissibleArea[] },
    ) => {
      const statuses: unknown[] = []
      for (const area of areas) {
        statuses.push(
          await rest.request(
            'POST',
            `/quests/${quest_id}/dismissible-content/${DISMISSIBLE_AREAS[area]}/dismiss`,
          ),
        )
      }
      return statuses.at(-1)
    },
  }),
  defineTool({
    name: 'discord_accept_quest',
    toolset: 'user-quests',
    command: ['quest', 'accept'],
    title: 'Accept a quest',
    description:
      'Enroll in a quest. Its task, such as playing a game, still has to be done for real. A person confirms it first.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /quests/{quest_id}/enroll'],
    input: { quest_id: snowflake('Quest') },
    confirmation: ({ quest_id }) => `Accept quest ${quest_id}?`,
    run: (rest, { quest_id }) =>
      rest.request('POST', `/quests/${quest_id}/enroll`, {
        body: { location: QUEST_INVENTORY_CARD },
      }),
  }),
  defineTool({
    name: 'discord_claim_quest_reward',
    toolset: 'user-quests',
    command: ['quest', 'claim'],
    title: 'Claim a quest reward',
    description:
      'Claim the reward of a completed quest. Some rewards are tied to the platform chosen here. A person confirms it first.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /quests/{quest_id}/claim-reward'],
    input: {
      quest_id: snowflake('Quest'),
      platform: z
        .enum(['cross_platform', 'xbox', 'playstation'])
        .default('cross_platform')
        .describe('Where the reward is redeemed'),
    },
    confirmation: ({ quest_id, platform }) =>
      `Claim the reward of quest ${quest_id} for ${platform.replace('_', ' ')}?`,
    run: (rest, { quest_id, platform }) =>
      rest.request('POST', `/quests/${quest_id}/claim-reward`, {
        body: { location: QUEST_INVENTORY_CARD, platform: PLATFORMS[platform] },
      }),
  }),
]
