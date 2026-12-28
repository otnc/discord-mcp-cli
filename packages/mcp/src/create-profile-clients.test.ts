import { parseConfig, withoutGatewayStore } from '@djsk/discord-mcp-cli-core'
import { describe, expect, it } from 'vitest'
import { createProfileClients } from './create-profile-clients'

const options = {
  config: undefined,
  env: {},
  defaultProfileName: undefined,
  acceptUserTokenRisk: false,
  clientVersion: '0.0.0',
  allowedMentions: undefined,
  warn: () => {},
  toolContext: () => withoutGatewayStore('unused'),
}

describe('createProfileClients', () => {
  it('says how to choose a profile for the MCP server when none is selected', async () => {
    await expect(createProfileClients(options).get()).rejects.toThrow(
      'No profile selected: no token or profile was given, DISCORD_BOT_TOKEN is not set, and the config has no defaultProfile. Set DISCORD_PROFILE or DISCORD_BOT_TOKEN in the server environment, or defaultProfile in the config.',
    )
  })

  it('says how to accept the user token risk for the MCP server', async () => {
    const config = parseConfig(
      '{ "profiles": { "me": { "type": "user", "token": { "env": "T" } } } }',
    )
    await expect(
      createProfileClients({ ...options, config, env: { T: 'x' } }).get('me'),
    ).rejects.toThrow(/DISCORD_MCP_ACCEPT_USER_TOKEN_RISK=1 in the server environment.$/)
  })

  it('refuses a resolved default profile outside the allowed profiles', async () => {
    const config = parseConfig(
      '{ "defaultProfile": "powerful", "profiles": { "powerful": { "type": "bot", "token": { "env": "T" } }, "alerts": { "type": "bot", "token": { "env": "T" } } } }',
    )
    const clients = createProfileClients({
      ...options,
      config,
      env: { T: 'x' },
      allowedProfiles: new Set(['alerts']),
    })
    await expect(clients.get()).rejects.toThrow(/Profile powerful is not one this server allows/)
    await expect(clients.get('alerts')).resolves.toMatchObject({ name: 'alerts' })
  })

  it('keeps other selection errors as they are', async () => {
    await expect(createProfileClients(options).get('missing')).rejects.toThrow(
      'Profile missing is not in the config',
    )
  })

  it('tries again after a failure, once the environment is fixed', async () => {
    const env: NodeJS.ProcessEnv = {}
    const clients = createProfileClients({ ...options, env })
    await expect(clients.get()).rejects.toThrow(/No profile selected/)
    env.DISCORD_BOT_TOKEN = 'bot-token'
    await expect(clients.get()).resolves.toMatchObject({ profileType: 'bot' })
  })

  it("keeps one MFA verifier per caller, so one person's code does not verify another's calls", async () => {
    const client = await createProfileClients({ ...options, env: { DISCORD_BOT_TOKEN: 'x' } }).get()
    expect(client.mfaVerifier('alice')).toBe(client.mfaVerifier('alice'))
    expect(client.mfaVerifier('alice')).not.toBe(client.mfaVerifier('bob'))
    expect(client.mfaVerifier(undefined)).not.toBe(client.mfaVerifier('alice'))
  })
})
