import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../../rest/rest-client'
import type { DiscordTool } from '../define-tool'
import { withoutGatewayStore } from '../without-gateway-store'
import { userProfileTools } from './user-profile-tools'

const joinHypeSquad: DiscordTool | undefined = userProfileTools.find(
  ({ name }) => name === 'discord_join_hypesquad',
)

describe('discord_join_hypesquad', () => {
  it.each([
    ['bravery', 1],
    ['brilliance', 2],
    ['balance', 3],
  ])('joins %s as house %i', async (house, houseId) => {
    if (!joinHypeSquad) throw new Error('No discord_join_hypesquad')
    const request = vi.fn(async () => undefined)
    await joinHypeSquad.run(
      { request } as unknown as RestClient,
      z.object(joinHypeSquad.input).parse({ house }),
      withoutGatewayStore('unused'),
    )
    expect(request).toHaveBeenCalledWith('POST', '/hypesquad/online', {
      body: { house_id: houseId },
    })
  })
})
