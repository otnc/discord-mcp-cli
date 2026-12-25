import { z } from 'zod'

type Component = {
  type: number
  custom_id?: string
  components?: Component[]
  accessory?: Component
  /** Groups of an overflow menu. */
  groups?: { components: Component[] }[]
  /** Items of a collapsible. */
  items?: { components?: Component[] }[]
}

const ComponentSchema: z.ZodType<Component> = z.lazy(() =>
  z.object({
    type: z.int(),
    custom_id: z.string().optional(),
    components: z.array(ComponentSchema).optional(),
    accessory: ComponentSchema.optional(),
    groups: z.array(z.object({ components: z.array(ComponentSchema) })).optional(),
    // A media gallery has items too, without components.
    items: z.array(z.object({ components: z.array(ComponentSchema).optional() })).optional(),
  }),
)

/**
 * Finds the component with `customId` among a message's components, looking
 * inside action rows, containers, collapsibles, overflow menus and section
 * accessories.
 *
 * @example
 * findComponent(message.components, 'confirm') // => { type: 2, custom_id: 'confirm', ... }
 */
export const findComponent = (components: unknown, customId: string) => {
  const walk = (list: readonly Component[]): Component | undefined => {
    for (const component of list) {
      if (component.custom_id === customId) return component
      const nested = walk([
        ...(component.components ?? []),
        ...(component.accessory ? [component.accessory] : []),
        ...(component.groups ?? []).flatMap((group) => group.components),
        ...(component.items ?? []).flatMap((item) => item.components ?? []),
      ])
      if (nested) return nested
    }
    return undefined
  }
  return walk(z.array(ComponentSchema).parse(components))
}
