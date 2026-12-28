import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { serverEnvFromArgs } from './server-args'

describe('serverEnvFromArgs', () => {
  it('sets a variable for each option given and leaves out the rest', () => {
    expect(
      serverEnvFromArgs({
        profile: 'bot-main',
        toolsets: 'default,moderation',
        tools: 'discord_send_message',
        'disabled-tools': 'discord_rest',
        'allowed-profiles': 'alerts,bot-main',
        'allowed-guilds': '123456789012345678',
        'fixed-arguments': '{"guild_id":"123456789012345678"}',
        'allowed-mentions': 'none',
        confirm: 'elicit',
        'read-only': true,
        'enable-rest': false,
      }),
    ).toEqual({
      DISCORD_PROFILE: 'bot-main',
      DISCORD_TOOLSETS: 'default,moderation',
      DISCORD_MCP_TOOLS: 'discord_send_message',
      DISCORD_MCP_DISABLED_TOOLS: 'discord_rest',
      DISCORD_MCP_ALLOWED_PROFILES: 'alerts,bot-main',
      DISCORD_MCP_ALLOWED_GUILDS: '123456789012345678',
      DISCORD_MCP_FIXED_ARGUMENTS: '{"guild_id":"123456789012345678"}',
      DISCORD_MCP_ALLOWED_MENTIONS: 'none',
      DISCORD_MCP_CONFIRM: 'elicit',
      DISCORD_MCP_READ_ONLY: '1',
    })
  })

  it('makes the config and audit log paths absolute', () => {
    const env = serverEnvFromArgs({ config: 'config.jsonc', 'audit-log': 'logs/audit.jsonl' })
    expect(env).toEqual({
      DISCORD_MCP_CLI_CONFIG: resolve('config.jsonc'),
      DISCORD_MCP_AUDIT_LOG: resolve('logs/audit.jsonl'),
    })
  })

  it('turns each flag into 1', () => {
    expect(
      serverEnvFromArgs({
        'read-only': true,
        'enable-rest': true,
        'audit-reads': true,
        'confirm-writes': true,
        'accept-user-token-risk': true,
      }),
    ).toEqual({
      DISCORD_MCP_READ_ONLY: '1',
      DISCORD_MCP_ENABLE_REST: '1',
      DISCORD_MCP_AUDIT_READS: '1',
      DISCORD_MCP_CONFIRM_WRITES: '1',
      DISCORD_MCP_ACCEPT_USER_TOKEN_RISK: '1',
    })
  })
})
