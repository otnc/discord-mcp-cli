import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

/** The quest card in the gift inventory, where the client accepts and claims quests. */
const QUEST_INVENTORY_CARD = 2
const PLATFORMS = { cross_platform: 0, xbox: 1, playstation: 2 } as const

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
