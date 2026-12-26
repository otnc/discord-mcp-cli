import type { ArgsDef } from 'citty'
import { z } from 'zod'
import { readFileAsDataUri } from './read-file-as-data-uri'
import { readMessageFile } from './read-message-file'

export type ToolField = {
  /** The input property, such as `channel_id`. */
  name: string
  /** The option that sets it, such as `channel-id`. */
  flag: string
  /**
   * How the option's text becomes the value: lists are comma-separated, json
   * is parsed, a number list is a list of numbers, a file is read, and files are read from comma-separated paths.
   */
  kind:
    | 'string'
    | 'number'
    | 'number-or-enum'
    | 'boolean'
    | 'enum'
    | 'list'
    | 'number-list'
    | 'json'
    | 'file'
    | 'files'
  options: readonly string[]
  required: boolean
  /** Whether `null` is accepted, given as the text `null`. */
  nullable: boolean
  description: string | undefined
}

type JsonSchemaProperty = {
  type?: string | string[]
  enum?: unknown[]
  items?: JsonSchemaProperty
  anyOf?: JsonSchemaProperty[]
  format?: string
  description?: string
}

const JsonSchemaPropertySchema: z.ZodType<JsonSchemaProperty> = z.lazy(() =>
  z.looseObject({
    type: z.union([z.string(), z.array(z.string())]).optional(),
    enum: z.array(z.unknown()).optional(),
    items: JsonSchemaPropertySchema.optional(),
    anyOf: z.array(JsonSchemaPropertySchema).optional(),
    format: z.string().optional(),
    description: z.string().optional(),
  }),
)

const ObjectJsonSchemaSchema = z.looseObject({
  properties: z.record(z.string(), JsonSchemaPropertySchema).default({}),
  required: z.array(z.string()).default([]),
})

const isNull = (property: JsonSchemaProperty) => property.type === 'null'

// zod writes a nullable field as anyOf, or as a list of types when it has no other keywords.
const branchesOf = (property: JsonSchemaProperty) =>
  property.anyOf ??
  (Array.isArray(property.type) ? property.type.map((type) => ({ ...property, type })) : [property])

const stringOptions = (property: JsonSchemaProperty) =>
  property.enum?.every((value) => typeof value === 'string') ? property.enum : undefined

const kindOf = (property: JsonSchemaProperty): ToolField['kind'] => {
  if (stringOptions(property)) return 'enum'
  switch (property.type) {
    case 'boolean':
      return 'boolean'
    case 'integer':
    case 'number':
      return 'number'
    case 'string':
      return property.format === 'data-uri' ? 'file' : 'string'
    case 'array': {
      if (property.format === 'files') return 'files'
      const itemKind = property.items === undefined ? 'json' : kindOf(property.items)
      if (itemKind === 'number') return 'number-list'
      return itemKind === 'string' || itemKind === 'enum' ? 'list' : 'json'
    }
    default:
      return 'json'
  }
}

/**
 * Describes each property of a tool's input as a command line option, from
 * the input's JSON Schema. Scalars and enums map to plain options, arrays of
 * scalars to comma-separated lists, and anything else to JSON text.
 *
 * @example
 * describeToolFields({ channel_id: z.string(), limit: z.int().optional() })
 * // => [{ name: 'channel_id', flag: 'channel-id', kind: 'string', required: true, ... }, ...]
 */
export const describeToolFields = (input: z.ZodRawShape) => {
  const schema = ObjectJsonSchemaSchema.parse(
    z.toJSONSchema(z.object(input), { io: 'input', unrepresentable: 'any' }),
  )
  return Object.entries(schema.properties).map(([name, declared]): ToolField => {
    const branches = branchesOf(declared)
    const property = branches.find((branch) => !isNull(branch)) ?? declared
    const named = branches.find((branch) => stringOptions(branch))
    const numberOrEnum = named && branches.some((branch) => kindOf(branch) === 'number')
    return {
      name,
      flag: name.replaceAll('_', '-'),
      kind: numberOrEnum ? 'number-or-enum' : kindOf(property),
      options: (stringOptions(named ?? property.items ?? property) as string[] | undefined) ?? [],
      required: schema.required.includes(name),
      nullable: branches.some(isNull),
      description: declared.description ?? property.description,
    }
  })
}

const kindHint = ({ kind, options }: ToolField) => {
  if (kind === 'list') {
    return options.length > 0 ? ` (comma-separated: ${options.join(', ')})` : ' (comma-separated)'
  }
  switch (kind) {
    case 'number-or-enum':
      return ` (number or one of: ${options.join(', ')})`
    case 'number-list':
      return ' (comma-separated numbers)'
    case 'json':
      return ' (JSON)'
    case 'file':
      return ' (file path or data URI)'
    case 'files':
      return ' (comma-separated file paths, or JSON)'
    default:
      return ''
  }
}

/** The citty options for the fields. */
export const toolFieldArgs = (fields: readonly ToolField[]): ArgsDef =>
  Object.fromEntries(
    fields.map((field) => {
      const description = `${field.description ?? field.name}${kindHint(field)}${field.nullable ? ', or null' : ''}`
      if (field.kind === 'boolean') {
        return [field.flag, { type: 'boolean', description }]
      }
      if (field.kind === 'enum') {
        return [
          field.flag,
          { type: 'enum', options: [...field.options], required: field.required, description },
        ]
      }
      return [
        field.flag,
        {
          type: 'string',
          valueHint: field.kind === 'file' ? 'path' : field.kind === 'files' ? 'paths' : field.kind,
          required: field.required,
          description,
        },
      ]
    }),
  )

const readJson = (field: ToolField, value: string) => {
  try {
    return JSON.parse(value) as unknown
  } catch (error) {
    throw new Error(`--${field.flag} is not valid JSON: ${(error as Error).message}`)
  }
}

const readNumber = (field: ToolField, text: string) => {
  const number = Number(text)
  // Number('') is 0, which would set an option left empty by accident.
  if (text.trim() === '' || Number.isNaN(number)) {
    throw new Error(`--${field.flag}: expected a number, got ${JSON.stringify(text)}`)
  }
  return number
}

const splitList = (text: string) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

const readValue = (field: ToolField, value: unknown) => {
  if (field.nullable && value === 'null') return null
  if (typeof value !== 'string') return value
  switch (field.kind) {
    case 'number-or-enum':
      return field.options.includes(value) ? value : readNumber(field, value)
    case 'number':
      return readNumber(field, value)
    case 'list':
      return splitList(value)
    case 'number-list':
      return splitList(value).map((item) => readNumber(field, item))
    case 'files':
      if (!value.trimStart().startsWith('[')) {
        try {
          return splitList(value).map(readMessageFile)
        } catch (error) {
          throw new Error(`--${field.flag}: ${(error as Error).message}`, { cause: error })
        }
      }
      return readJson(field, value)
    case 'json':
      return readJson(field, value)
    case 'file':
      if (value.startsWith('data:')) return value
      try {
        return readFileAsDataUri(value)
      } catch (error) {
        throw new Error(`--${field.flag}: ${(error as Error).message}`, { cause: error })
      }
    default:
      return value
  }
}

/**
 * Turns parsed options back into a tool input, then checks it against the
 * tool's schema. A failure names the options, not the input properties.
 *
 * @example
 * readToolInput(tool.input, fields, { 'channel-id': '123456789012345678' })
 */
export const readToolInput = (
  input: z.ZodRawShape,
  fields: readonly ToolField[],
  args: Record<string, unknown>,
) => {
  const raw = Object.fromEntries(
    fields
      .filter((field) => args[field.flag] !== undefined)
      .map((field) => [field.name, readValue(field, args[field.flag])]),
  )
  const result = z.object(input).safeParse(raw)
  if (result.success) return result.data
  const flagOf = (name: PropertyKey | undefined) =>
    fields.find((field) => field.name === name)?.flag ?? String(name)
  throw new Error(
    result.error.issues.map((issue) => `--${flagOf(issue.path[0])}: ${issue.message}`).join('\n'),
  )
}
