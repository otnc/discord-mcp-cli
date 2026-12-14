import { describe, expect, it } from 'vitest'
import type { McpTool } from './mcp-tool'
import { selectTools } from './select-tools'

const tool = (name: string, overrides: Partial<McpTool> = {}): McpTool => ({
  name,
  toolset: 'default',
  title: name,
  description: name,
  profileTypes: ['bot', 'user'],
  access: 'read',
  input: {},
  run: async () => undefined,
  ...overrides,
})

const tools = [
  tool('read'),
  tool('write', { access: 'write' }),
  tool('delete', { access: 'destructive' }),
  tool('webhook', { profileTypes: ['webhook'], access: 'write' }),
]
const rest = tool('rest', { profileTypes: ['bot', 'user', 'webhook'], access: 'destructive' })
const names = (selected: readonly McpTool[]) => selected.map((selectedTool) => selectedTool.name)
const base = { toolsets: ['default'] as const, readOnly: false, enableRest: false }

describe('selectTools', () => {
  it('exposes the tools that work with the server profile type', () => {
    expect(names(selectTools(tools, rest, { ...base, profileType: 'bot' }))).toEqual([
      'read',
      'write',
      'delete',
    ])
    expect(names(selectTools(tools, rest, { ...base, profileType: 'webhook' }))).toEqual([
      'webhook',
    ])
  })

  it('keeps only read tools in read-only mode', () => {
    expect(
      names(selectTools(tools, rest, { ...base, readOnly: true, profileType: 'user' })),
    ).toEqual(['read'])
  })

  it('adds the REST tool only when enabled', () => {
    expect(
      names(selectTools(tools, rest, { ...base, enableRest: true, profileType: 'webhook' })),
    ).toEqual(['webhook', 'rest'])
  })

  it('leaves the REST tool out in read-only mode even when enabled', () => {
    const selection = { ...base, enableRest: true, readOnly: true, profileType: 'bot' as const }
    expect(names(selectTools(tools, rest, selection))).toEqual(['read'])
  })

  it('narrows the selection to the tools named, without adding any', () => {
    const selection = {
      ...base,
      tools: new Set(['write', 'webhook', 'rest']),
      profileType: 'bot' as const,
    }
    expect(names(selectTools(tools, rest, selection))).toEqual(['write'])
  })

  it('leaves out the disabled tools, the REST tool included', () => {
    const selection = {
      ...base,
      enableRest: true,
      disabledTools: new Set(['delete', 'rest']),
      profileType: 'bot' as const,
    }
    expect(names(selectTools(tools, rest, selection))).toEqual(['read', 'write'])
  })

  it('exposes nothing from toolsets that are not enabled', () => {
    expect(selectTools(tools, rest, { ...base, toolsets: [], profileType: 'bot' })).toEqual([])
  })
})
