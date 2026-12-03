import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { unrecorded } from '../../../docs/.vitepress/lib/config/loaders.ts'
import fixture        from '../common/reproduce/suite.json' with { type: 'json' }

const LOADER = fileURLToPath(new URL('../../../docs/.vitepress/theme/components/reproduce/suite.data.ts', import.meta.url))

describe('the data loaders the suite serves', () => {
  it('serves what a loader returns for a build holding none of the files it watches', async () => {
    const { load } = unrecorded()
    const served   = await (load as { handler: (id: string) => Promise<string> }).handler(LOADER)
    expect(served).toBe(`export const data = ${JSON.stringify(fixture)}`)
  })
})
