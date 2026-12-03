import { z } from 'zod'

type Component = {
  type: number
  custom_id?: string
  components?: Component[]
  accessory?: Component
}

const ComponentSchema: z.ZodType<Component> = z.lazy(() =>
  z.object({
    type: z.int(),
    custom_id: z.string().optional(),
    components: z.array(ComponentSchema).optional(),
    accessory: ComponentSchema.optional(),
  }),
)

/**
 * Finds the component with `customId` among a message's components, looking
 * inside action rows, containers and section accessories.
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
      ])
      if (nested) return nested
    }
    return undefined
  }
  return walk(z.array(ComponentSchema).parse(components))
}
