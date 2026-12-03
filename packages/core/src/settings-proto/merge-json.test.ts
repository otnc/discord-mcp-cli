import { describe, expect, it } from 'vitest'
import { mergeJson } from './merge-json'

describe('mergeJson', () => {
  it('keeps the fields the change leaves out, at every depth', () => {
    expect(
      mergeJson(
        {
          theme: 'DARK',
          developerMode: false,
          clientThemeSettings: { backgroundGradientPresetId: 4 },
        },
        { developerMode: true, clientThemeSettings: { backgroundGradientAngle: 90 } },
      ),
    ).toEqual({
      theme: 'DARK',
      developerMode: true,
      clientThemeSettings: { backgroundGradientPresetId: 4, backgroundGradientAngle: 90 },
    })
  })

  it('replaces lists and plain values instead of merging them', () => {
    expect(mergeJson({ guildFolders: [1, 2], status: 'online' }, { guildFolders: [3] })).toEqual({
      guildFolders: [3],
      status: 'online',
    })
    expect(mergeJson({ theme: { a: 1 } }, { theme: 'LIGHT' })).toEqual({ theme: 'LIGHT' })
    expect(mergeJson('DARK', { a: 1 })).toEqual({ a: 1 })
  })

  it('clears a field set to null', () => {
    expect(
      mergeJson({ customStatus: { text: 'away' }, theme: 'DARK' }, { customStatus: null }),
    ).toEqual({
      theme: 'DARK',
    })
  })
})
