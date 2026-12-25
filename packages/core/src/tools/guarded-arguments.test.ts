import { describe, expect, it } from 'vitest'
import { GUARDED_ARGUMENTS, INVITE_CODE_TOOLS } from '../guard/create-target-guard'
import { allTools } from './all-tools'

const TARGET_ARGUMENT = /(^|_)(guild|channel|thread|webhook)_ids?$/

// Arguments that name a guild or channel without making the call reach it, each with the reason.
const UNGUARDED: Record<string, string> = {
  afk_channel_id: 'a setting of the guild being edited, whose guild_id is checked',
  system_channel_id: 'a setting of the guild being edited, whose guild_id is checked',
  rules_channel_id: 'a setting of the guild being edited, whose guild_id is checked',
  public_updates_channel_id: 'a setting of the guild being edited, whose guild_id is checked',
  safety_alerts_channel_id: 'a setting of the guild being edited, whose guild_id is checked',
  parent_id: 'the category of a channel in the guild or channel that is checked',
  default_channel_ids: 'onboarding settings of the guild being edited',
  source_guild_id: 'only where a soundboard sound comes from; it plays in the checked channel',
}

describe('the target guard', () => {
  it('reads every tool argument that names a guild or channel the call reaches', () => {
    const unread = allTools.flatMap((tool) =>
      Object.keys(tool.input)
        .filter((name) => TARGET_ARGUMENT.test(name) || name === 'parent_id')
        .filter((name) => !GUARDED_ARGUMENTS.includes(name) && !(name in UNGUARDED))
        .map((name) => `${tool.name}.${name}`),
    )
    expect(unread).toEqual([])
  })

  it('looks up the code of exactly the tools that send it to an invite route', () => {
    const inviteTools = allTools
      .filter((tool) => 'code' in tool.input)
      .filter((tool) => tool.routes.some((route) => route.includes('/invites/{code}')))
      .map((tool) => tool.name)
    expect([...INVITE_CODE_TOOLS].sort()).toEqual(inviteTools.sort())
  })
})
