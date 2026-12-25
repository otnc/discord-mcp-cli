import { describe, expect, it } from 'vitest'
import { findComponent } from './find-component'

describe('findComponent', () => {
  it('finds a button in an action row', () => {
    const button = { type: 2, custom_id: 'confirm', label: 'OK' }
    expect(
      findComponent(
        [{ type: 1, components: [{ type: 2, custom_id: 'cancel' }, button] }],
        'confirm',
      ),
    ).toEqual({ type: 2, custom_id: 'confirm' })
  })

  it('finds an accessory of a section inside a container', () => {
    const components = [
      {
        type: 17,
        components: [
          { type: 10, content: 'Pick one' },
          {
            type: 9,
            components: [{ type: 10, content: 'Item' }],
            accessory: { type: 2, custom_id: 'buy' },
          },
        ],
      },
    ]
    expect(findComponent(components, 'buy')).toEqual({ type: 2, custom_id: 'buy' })
  })

  it('finds an overflow menu item in a collapsible, next to a media gallery', () => {
    const item = { type: 26, custom_id: 'edit' }
    expect(
      findComponent(
        [
          { type: 12, items: [{ media: { url: 'https://example.com/a.png' } }] },
          {
            type: 24,
            items: [
              {
                label: 'Details',
                components: [
                  { type: 1, components: [{ type: 25, groups: [{ components: [item] }] }] },
                ],
              },
            ],
          },
        ],
        'edit',
      ),
    ).toEqual(item)
  })

  it('returns undefined when no component has the custom_id', () => {
    expect(findComponent([{ type: 1, components: [{ type: 3, custom_id: 'menu' }] }], 'x')).toBe(
      undefined,
    )
  })
})
