import { z } from 'zod'
import { snowflake } from './fields'

const componentId = z.int().min(0).optional().describe('A number of your choice for this component')
const customId = z.string().min(1).max(100).describe('Sent back to the bot when a user uses it')
const link = z.string().max(2048)
const media = z.looseObject({
  url: link.describe('An https URL, or attachment://name for an attached file'),
})
const emoji = z.looseObject({
  id: snowflake('Emoji').optional().describe('A custom emoji'),
  name: z.string().max(32).optional().describe('A Unicode emoji, or the name of the custom one'),
  animated: z.boolean().optional(),
})

const button = z.looseObject({
  type: z.literal(2).describe('Button'),
  id: componentId,
  style: z
    .int()
    .min(1)
    .max(6)
    .describe(
      '1 primary, 2 secondary, 3 success, 4 danger and 5 link need custom_id except 5, which needs url; 6 premium needs sku_id',
    ),
  custom_id: customId.optional(),
  label: z.string().max(80).optional(),
  emoji: emoji.optional(),
  url: link.optional(),
  sku_id: snowflake('SKU').optional(),
  disabled: z.boolean().optional(),
})

const menuActionItem = z.looseObject({
  type: z.literal(26).describe('Menu action item'),
  id: componentId,
  label: z.string().min(1).max(80),
  style: z
    .literal([1, 2, 3])
    .optional()
    .describe('1 default and 2 danger need custom_id; 3 link needs url'),
  custom_id: customId.optional(),
  url: z.string().max(512).optional(),
  description: z.string().min(1).max(100).optional().describe('Text below the label'),
  emoji: emoji.optional(),
  disabled: z.boolean().optional(),
})

const MAX_MENU_ITEMS = 8

const overflowMenu = z.looseObject({
  type: z.literal(25).describe('Overflow menu, which needs the IS_COMPONENTS_V2 flag'),
  id: componentId,
  groups: z
    .array(
      z.looseObject({
        label: z.string().min(1).max(80).optional().describe('Header above the group'),
        components: z.array(menuActionItem).min(1).max(MAX_MENU_ITEMS),
      }),
    )
    .min(1)
    .max(8)
    .refine(
      (groups) =>
        groups.reduce((total, group) => total + group.components.length, 0) <= MAX_MENU_ITEMS,
      `At most ${MAX_MENU_ITEMS} items across all groups`,
    )
    .describe(`Groups of menu action items, at most ${MAX_MENU_ITEMS} items in all`),
})

const selectFields = {
  id: componentId,
  custom_id: customId,
  placeholder: z.string().max(150).optional(),
  min_values: z.int().min(0).max(25).optional(),
  max_values: z.int().min(1).max(25).optional(),
  disabled: z.boolean().optional(),
}

const defaultValues = z
  .array(z.looseObject({ id: snowflake('Default'), type: z.enum(['user', 'role', 'channel']) }))
  .max(25)
  .optional()
  .describe('Values chosen before the user picks')

const stringSelect = z.looseObject({
  type: z.literal(3).describe('String select'),
  ...selectFields,
  options: z
    .array(
      z.looseObject({
        label: z.string().min(1).max(100),
        value: z.string().min(1).max(100),
        description: z.string().max(100).optional(),
        emoji: emoji.optional(),
        default: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(25),
})

const entitySelect = z.looseObject({
  type: z
    .literal([5, 6, 7, 8])
    .describe('Select of 5 users, 6 roles, 7 users and roles, 8 channels'),
  ...selectFields,
  default_values: defaultValues,
  channel_types: z
    .array(z.int().min(0))
    .optional()
    .describe('Channel types a channel select offers'),
})

const actionRow = z.looseObject({
  type: z.literal(1).describe('Action row'),
  id: componentId,
  components: z
    .array(z.discriminatedUnion('type', [button, overflowMenu, stringSelect, entitySelect]))
    .min(1)
    .max(5)
    .describe('Up to 5 buttons and overflow menus, or one select'),
})

const textDisplay = z.looseObject({
  type: z.literal(10).describe('Text display'),
  id: componentId,
  content: z.string().min(1).max(4000).describe('Markdown text'),
})

const thumbnail = z.looseObject({
  type: z.literal(11).describe('Thumbnail'),
  id: componentId,
  media,
  description: z.string().min(1).max(1024).optional(),
  spoiler: z.boolean().optional(),
  size: z
    .literal([0, 1, 2, 3, 4])
    .optional()
    .describe('0 large responsive (default), 1 large, 2 medium responsive, 3 medium, 4 small'),
})

const section = z.looseObject({
  type: z.literal(9).describe('Section'),
  id: componentId,
  components: z.array(textDisplay).min(1).max(3),
  accessory: z.discriminatedUnion('type', [button, thumbnail, overflowMenu]),
})

const mediaGallery = z.looseObject({
  type: z.literal(12).describe('Media gallery'),
  id: componentId,
  items: z
    .array(
      z.looseObject({
        media,
        description: z.string().min(1).max(1024).optional(),
        spoiler: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(10),
})

const file = z.looseObject({
  type: z.literal(13).describe('File'),
  id: componentId,
  file: z.looseObject({ url: link.describe('attachment://name of an attached file') }),
  spoiler: z.boolean().optional(),
})

const separator = z.looseObject({
  type: z.literal(14).describe('Separator'),
  id: componentId,
  divider: z.boolean().optional(),
  spacing: z.literal([1, 2]).optional().describe('1 small, 2 large'),
})

const collapsible = z.looseObject({
  type: z.literal(24).describe('Collapsible'),
  id: componentId,
  items: z
    .array(
      z.looseObject({
        label: z.string().min(1).max(100),
        description: z.string().min(1).max(100).optional(),
        expanded: z.boolean().optional().describe('Whether the item starts expanded'),
        components: z
          .array(
            z.discriminatedUnion('type', [
              actionRow,
              section,
              textDisplay,
              mediaGallery,
              file,
              separator,
            ]),
          )
          .min(1)
          .max(40),
      }),
    )
    .min(1)
    .max(10),
})

const container = z.looseObject({
  type: z.literal(17).describe('Container'),
  id: componentId,
  accent_color: z.int().min(0).max(0xffffff).nullable().optional(),
  spoiler: z.boolean().optional(),
  components: z
    .array(
      z.discriminatedUnion('type', [
        actionRow,
        section,
        textDisplay,
        mediaGallery,
        file,
        separator,
        collapsible,
      ]),
    )
    .min(1),
})

export const messageComponents = z
  .array(
    z.discriminatedUnion('type', [
      actionRow,
      section,
      textDisplay,
      mediaGallery,
      file,
      separator,
      collapsible,
      container,
    ]),
  )
  .max(40)
  .optional()
  .describe(
    'Message components. Without the IS_COMPONENTS_V2 flag only action rows may be sent; with it, the message has no content or embeds',
  )
