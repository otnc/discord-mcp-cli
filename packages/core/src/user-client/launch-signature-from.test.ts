import { describe, expect, it } from 'vitest'
import { launchSignatureFrom } from './launch-signature-from'

describe('launchSignatureFrom', () => {
  it('clears the twelve client mod bits and keeps every other bit', () => {
    // Expected value: the all-ones UUID v4 masked with the pseudocode's bit string on Userdoccers.
    expect(launchSignatureFrom('ffffffff-ffff-4fff-bfff-ffffffffffff')).toBe(
      'ff7fefef-f7ef-47ff-9f7e-ffbffefff7ff',
    )
  })

  it('leaves a UUID without client mod bits as it is', () => {
    expect(launchSignatureFrom('00000000-0000-4000-8000-000000000000')).toBe(
      '00000000-0000-4000-8000-000000000000',
    )
  })
})
