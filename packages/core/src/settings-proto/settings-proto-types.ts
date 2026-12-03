import { bytesFromBase64, bytesToBase64 } from './base64'

export const SETTINGS_KINDS = ['preloaded', 'frecency'] as const
export type SettingsKind = (typeof SETTINGS_KINDS)[number]

/** The number Discord's routes use for each kind of settings proto. */
export const settingsTypeNumber = (kind: SettingsKind) => {
  switch (kind) {
    case 'preloaded':
      return 1
    case 'frecency':
      return 2
  }
}

// The protobuf-ts message types, by shape, so core does not import their runtime package.
type ProtoMessageType<Message> = {
  fromBinary(bytes: Uint8Array): Message
  toBinary(message: Message): Uint8Array
  toJson(message: Message): unknown
  fromJson(json: unknown): Message
}

const codecOf = <Message>(type: ProtoMessageType<Message>) => ({
  /** Decodes the base64 `settings` Discord sends into protobuf JSON. */
  decode: (base64: string) => type.toJson(type.fromBinary(bytesFromBase64(base64))),
  /** Encodes protobuf JSON into the base64 `settings` Discord accepts. */
  encode: (json: unknown) => bytesToBase64(type.toBinary(type.fromJson(json))),
})

/**
 * Loads the codec for one kind of settings. The protos are a large package,
 * so they load on the first call that needs them.
 *
 * @example
 * const codec = await loadSettingsCodec('preloaded')
 * codec.decode(response.settings) // => { versions: { dataVersion: 12 }, appearance: { ... } }
 */
export const loadSettingsCodec = async (kind: SettingsKind) => {
  const protos = await import('discord-protos')
  switch (kind) {
    case 'preloaded':
      return codecOf(protos.PreloadedUserSettings)
    case 'frecency':
      return codecOf(protos.FrecencyUserSettings)
  }
}
