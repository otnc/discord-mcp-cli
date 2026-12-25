import { describe, expect, it } from 'vitest'
import { modalSubmission } from './modal-submission'

const labelled = (id: number, component: Record<string, unknown>) => ({
  type: 18,
  id,
  label: 'Label',
  component,
})

describe('modalSubmission', () => {
  it('answers each input inside labels with its value, leaving out display text', () => {
    const components = [
      { type: 10, id: 1, content: 'Tell us more' },
      labelled(2, { type: 4, id: 3, custom_id: 'text', style: 2 }),
      labelled(4, { type: 3, id: 5, custom_id: 'colour', options: [] }),
      labelled(6, { type: 23, id: 7, custom_id: 'agree' }),
    ]
    expect(modalSubmission(components, { text: 'hi', colour: ['red'], agree: true })).toEqual([
      { type: 18, id: 2, component: { type: 4, id: 3, custom_id: 'text', value: 'hi' } },
      { type: 18, id: 4, component: { type: 3, id: 5, custom_id: 'colour', values: ['red'] } },
      { type: 18, id: 6, component: { type: 23, id: 7, custom_id: 'agree', value: true } },
    ])
  })

  it('answers a color picker with its RGB integer', () => {
    expect(
      modalSubmission([labelled(1, { type: 28, id: 2, custom_id: 'accent' })], {
        accent: 0x5865f2,
      }),
    ).toEqual([
      { type: 18, id: 1, component: { type: 28, id: 2, custom_id: 'accent', value: 0x5865f2 } },
    ])
  })

  it('answers text inputs in action rows, the older layout', () => {
    expect(
      modalSubmission([{ type: 1, components: [{ type: 4, custom_id: 'name' }] }], { name: 'Ann' }),
    ).toEqual([{ type: 1, components: [{ type: 4, custom_id: 'name', value: 'Ann' }] }])
  })

  it.each([
    ['a text input', { type: 4, custom_id: 'x' }, { value: '' }],
    ['a checkbox', { type: 23, custom_id: 'x' }, { value: false }],
    ['a color picker', { type: 28, custom_id: 'x' }, { value: null }],
    ['a select', { type: 3, custom_id: 'x' }, { values: [] }],
    ['a file upload', { type: 19, custom_id: 'x' }, { values: [] }],
  ])('leaves %s that was not given empty', (_, component, empty) => {
    expect(modalSubmission([labelled(1, component)], {})).toEqual([
      { type: 18, id: 1, component: { ...component, ...empty } },
    ])
  })

  it('refuses a value for an input the modal does not have, naming the ones it has', () => {
    expect(() =>
      modalSubmission([labelled(1, { type: 4, custom_id: 'text' })], { txt: 'hi' }),
    ).toThrow('The modal has no input txt; its inputs are text')
  })
})
