import { defaultTools } from '@djsk/discord-mcp-cli-core'
import { describe, expect, it } from 'vitest'
import { fixedArgumentsByTool } from './fixed-arguments'

const GUILD = '123456789012345678'

describe('fixedArgumentsByTool', () => {
  it('fixes a value for the tools that take that argument, and only those', () => {
    const { byTool } = fixedArgumentsByTool(defaultTools, { guild_id: GUILD })
    expect(byTool.get('discord_get_guild')).toEqual({ guild_id: GUILD })
    expect(byTool.has('discord_get_channel')).toBe(false)
  })

  it('refuses a value a tool would refuse, naming the tool and argument', () => {
    expect(() => fixedArgumentsByTool(defaultTools, { guild_id: 'main' })).toThrow(
      /does not fit discord_\w+:[\s\S]*guild_id/,
    )
  })

  it('reports the arguments no tool takes', () => {
    expect(fixedArgumentsByTool(defaultTools, { gild_id: GUILD, guild_id: GUILD }).unused).toEqual([
      'gild_id',
    ])
  })
})
