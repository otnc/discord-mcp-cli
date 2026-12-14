import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { allTools } from './all-tools'

// Names a model fills in correctly without a description. Anything with a
// unit, a range or values whose meaning is not in the name is not on this list.
const SELF_EXPLAINING = new Set(['name', 'content', 'topic', 'nick', 'query'])

const undescribedArguments = () =>
  allTools.flatMap((tool) => {
    const { properties = {} } = z.toJSONSchema(z.object(tool.input), { io: 'input' })
    return Object.entries(properties)
      .filter(
        ([name, schema]) =>
          !SELF_EXPLAINING.has(name) && typeof schema === 'object' && !schema.description,
      )
      .map(([name]) => `${tool.name} ${name}`)
  })

describe('tool arguments', () => {
  it('each have a description unless the name explains itself', () => {
    expect(undescribedArguments()).toEqual([])
  })
})
