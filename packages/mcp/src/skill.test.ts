import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { TOOLSETS } from './settings'
import { allTools } from './tools/all-tools'
import { restTool } from './tools/rest-tool'

const skill = await readFile(
  new URL('../../../skills/discord-mcp-cli/SKILL.md', import.meta.url),
  'utf8',
)

describe('the discord-mcp-cli skill', () => {
  it('names only tools that exist', () => {
    const known = new Set([...allTools, restTool].map((tool) => tool.name))
    const named = new Set(skill.match(/\bdiscord_[a-z_]+\b/g))
    expect([...named].filter((name) => !known.has(name))).toEqual([])
    expect(named.size).toBeGreaterThan(5)
  })

  it('lists every opt-in toolset', () => {
    for (const toolset of TOOLSETS.filter((name) => name !== 'default')) {
      expect(skill).toContain(`\`${toolset}\``)
    }
  })

  it('has the name and a description in its frontmatter', () => {
    expect(skill).toMatch(/^---\r?\nname: discord-mcp-cli\r?\ndescription: .{50,}\r?\n---\r?\n/)
  })
})
