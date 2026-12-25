import { z } from 'zod'

const COMPONENT = {
  ACTION_ROW: 1,
  TEXT_INPUT: 4,
  LABEL: 18,
  RADIO_GROUP: 21,
  CHECKBOX: 23,
  COLOR_PICKER: 28,
} as const

const InputSchema = z.looseObject({
  type: z.int(),
  id: z.int().optional(),
  custom_id: z.string(),
})
const TopLevelSchema = z.union([
  z.looseObject({
    type: z.literal(COMPONENT.ACTION_ROW),
    id: z.int().optional(),
    components: z.array(InputSchema),
  }),
  z.looseObject({
    type: z.literal(COMPONENT.LABEL),
    id: z.int().optional(),
    component: InputSchema,
  }),
  // Text displays and other components that take no answer.
  z
    .looseObject({
      type: z.int().refine((type) => type !== COMPONENT.ACTION_ROW && type !== COMPONENT.LABEL),
    })
    .transform(() => undefined),
])

export type ModalValue = string | readonly string[] | boolean | number

const answer = (input: z.infer<typeof InputSchema>, given: ModalValue | undefined) => {
  const base = { type: input.type, id: input.id, custom_id: input.custom_id }
  switch (input.type) {
    case COMPONENT.TEXT_INPUT:
    case COMPONENT.RADIO_GROUP:
      return { ...base, value: given ?? '' }
    case COMPONENT.CHECKBOX:
      return { ...base, value: given ?? false }
    case COMPONENT.COLOR_PICKER:
      return { ...base, value: given ?? null }
    // Selects, file uploads and checkbox groups answer with a list.
    default:
      return { ...base, values: given ?? [] }
  }
}

/**
 * Builds the components a modal submission sends, mirroring the modal Discord
 * opened: each input answers with the value given for its custom_id, and an
 * input without one is sent empty. Components that take no answer, such as
 * text displays, are left out.
 *
 * Throws when a value names a custom_id the modal does not have.
 *
 * @example
 * modalSubmission(modal.components, { reason: 'Spam', agree: true })
 */
export const modalSubmission = (
  components: readonly unknown[],
  values: Readonly<Record<string, ModalValue>>,
) => {
  const rows = components.flatMap((component) => TopLevelSchema.parse(component) ?? [])
  const inputs = rows.flatMap((row) =>
    row.type === COMPONENT.ACTION_ROW ? row.components : [row.component],
  )
  const known = new Set(inputs.map((input) => input.custom_id))
  const unknown = Object.keys(values).filter((customId) => !known.has(customId))
  if (unknown.length > 0) {
    throw new Error(
      `The modal has no input ${unknown.join(', ')}; its inputs are ${[...known].join(', ')}`,
    )
  }
  return rows.map((row) =>
    row.type === COMPONENT.ACTION_ROW
      ? {
          type: row.type,
          id: row.id,
          components: row.components.map((input) => answer(input, values[input.custom_id])),
        }
      : {
          type: row.type,
          id: row.id,
          component: answer(row.component, values[row.component.custom_id]),
        },
  )
}
