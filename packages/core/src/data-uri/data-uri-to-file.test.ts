import { describe, expect, it } from 'vitest'
import { dataUriToFile } from './data-uri-to-file'

describe('dataUriToFile', () => {
  it.each([
    ['data:image/png;base64,UE5H', 'sticker.png', 'image/png'],
    ['data:image/apng;base64,UE5H', 'sticker.png', 'image/apng'],
    ['data:image/gif;base64,UE5H', 'sticker.gif', 'image/gif'],
    ['data:application/json;base64,UE5H', 'sticker.json', 'application/json'],
    ['data:text/csv;base64,UE5H', 'sticker.csv', 'text/csv'],
  ])('decodes %s into %s', async (uri, name, type) => {
    const file = dataUriToFile(uri, 'sticker')
    expect(file.name).toBe(name)
    expect(file.data.type).toBe(type)
    expect(await file.data.text()).toBe('PNG')
  })
})
