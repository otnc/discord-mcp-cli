import { PreloadedUserSettings } from 'discord-protos'
import { describe, expect, it, vi } from 'vitest'
import type { RestClient } from '../../rest/rest-client'
import { bytesFromBase64, bytesToBase64 } from '../../settings-proto/base64'
import { withoutGatewayStore } from '../without-gateway-store'
import { userSettingsTools } from './user-settings-tools'

const toolNamed = (name: string) => {
  const tool = userSettingsTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}

const encode = (json: unknown) =>
  bytesToBase64(PreloadedUserSettings.toBinary(PreloadedUserSettings.fromJson(json as never)))
const decode = (base64: string) =>
  PreloadedUserSettings.toJson(PreloadedUserSettings.fromBinary(bytesFromBase64(base64)))

const CURRENT = {
  versions: { clientVersion: 1, serverVersion: 7, dataVersion: 42 },
  appearance: { theme: 'THEME_DARK', developerMode: false },
  privacy: { defaultGuildsRestricted: true },
}

const fakeRest = (responses: unknown[]) => {
  const request = vi.fn(async (..._args: unknown[]): Promise<unknown> => responses.shift())
  return { rest: { request } as unknown as RestClient, request }
}

describe('discord_get_settings', () => {
  it('decodes the settings proto, keeping only the named top-level fields', async () => {
    const { rest, request } = fakeRest([{ settings: encode(CURRENT) }])
    const result = await toolNamed('discord_get_settings').run(
      rest,
      {
        kind: 'preloaded',
        fields: ['appearance'],
      } as never,
      withoutGatewayStore('unused'),
    )
    expect(request).toHaveBeenCalledWith('GET', '/users/@me/settings-proto/1')
    expect(result).toEqual({ appearance: { theme: 'THEME_DARK' } })
  })
})

describe('discord_edit_settings', () => {
  it('sends each changed top-level field whole, merged into its current value', async () => {
    const { rest, request } = fakeRest([
      { settings: encode(CURRENT) },
      { settings: encode({ appearance: { theme: 'THEME_DARK', developerMode: true } }) },
    ])
    const result = await toolNamed('discord_edit_settings').run(
      rest,
      {
        kind: 'preloaded',
        settings: { appearance: { developerMode: true } },
      } as never,
      withoutGatewayStore('unused'),
    )
    const [method, path, options] = request.mock.calls[1] ?? []
    expect([method, path]).toEqual(['PATCH', '/users/@me/settings-proto/1'])
    const { settings, required_data_version } = (options as { body: Record<string, unknown> }).body
    expect(required_data_version).toBe(42)
    expect(decode(settings as string)).toEqual({
      appearance: { theme: 'THEME_DARK', developerMode: true },
    })
    expect(result).toEqual({
      settings: { appearance: { theme: 'THEME_DARK', developerMode: true } },
      out_of_date: undefined,
    })
  })
})
