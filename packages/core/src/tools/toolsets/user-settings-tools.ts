import { z } from 'zod'
import type { RestClient } from '../../rest/rest-client'
import { mergeJson } from '../../settings-proto/merge-json'
import {
  loadSettingsCodec,
  SETTINGS_KINDS,
  type SettingsKind,
  settingsTypeNumber,
} from '../../settings-proto/settings-proto-types'
import { defineTool } from '../define-tool'
import { USER_ONLY } from '../fields'

const SettingsResponseSchema = z.looseObject({
  settings: z.string(),
  out_of_date: z.boolean().optional(),
})
const SettingsJsonSchema = z.record(z.string(), z.unknown())
const VersionsSchema = z.looseObject({
  versions: z.looseObject({ dataVersion: z.number().optional() }).optional(),
})

const kind = z
  .enum(SETTINGS_KINDS)
  .default('preloaded')
  .describe('preloaded holds most settings; frecency holds favorites and recently used items')

const settingsPath = (settingsKind: SettingsKind) =>
  `/users/@me/settings-proto/${settingsTypeNumber(settingsKind)}`

const readSettings = async (rest: RestClient, settingsKind: SettingsKind) => {
  const codec = await loadSettingsCodec(settingsKind)
  const { settings } = SettingsResponseSchema.parse(
    await rest.request('GET', settingsPath(settingsKind)),
  )
  return { codec, current: SettingsJsonSchema.parse(codec.decode(settings)) }
}

export const userSettingsTools = [
  defineTool({
    name: 'discord_get_settings',
    toolset: 'user-settings',
    command: ['settings', 'get'],
    title: 'Get your client settings',
    description:
      'Get your Discord client settings as protobuf JSON, such as appearance, privacy, notifications or status. Name top-level fields to get only those.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/settings-proto/{type}'],
    input: {
      kind,
      fields: z
        .array(z.string().min(1))
        .optional()
        .describe('Top-level fields to return, such as appearance or privacy'),
    },
    run: async (rest, { kind: settingsKind, fields }) => {
      const { current } = await readSettings(rest, settingsKind)
      return fields === undefined
        ? current
        : Object.fromEntries(Object.entries(current).filter(([field]) => fields.includes(field)))
    },
  }),
  defineTool({
    name: 'discord_edit_settings',
    toolset: 'user-settings',
    command: ['settings', 'edit'],
    title: 'Change your client settings',
    description:
      'Change Discord client settings, given as protobuf JSON by top-level field, such as {"appearance":{"developerMode":true}}. Fields left out keep their current values. Discord limits this route heavily, so batch changes into one call.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['GET /users/@me/settings-proto/{type}', 'PATCH /users/@me/settings-proto/{type}'],
    input: {
      kind,
      settings: z
        .record(z.string(), z.record(z.string(), z.unknown()))
        .refine((settings) => Object.keys(settings).length > 0, 'Give at least one field.')
        .refine((settings) => !('versions' in settings), 'versions is managed by Discord.')
        .describe('Changes by top-level field; null inside a field clears that value'),
    },
    run: async (rest, { kind: settingsKind, settings }) => {
      const { codec, current } = await readSettings(rest, settingsKind)
      // Discord resets every subfield of a top-level field that the request leaves out,
      // so each changed field is sent whole, merged into its current value.
      const changed = Object.fromEntries(
        Object.entries(settings).map(([field, change]) => [
          field,
          mergeJson(current[field], change),
        ]),
      )
      const response = SettingsResponseSchema.parse(
        await rest.request('PATCH', settingsPath(settingsKind), {
          body: {
            settings: codec.encode(changed),
            required_data_version: VersionsSchema.parse(current).versions?.dataVersion,
          },
        }),
      )
      return { settings: codec.decode(response.settings), out_of_date: response.out_of_date }
    },
  }),
]
