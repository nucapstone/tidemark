import path from 'node:path'

import { loadConfigFromFile }   from 'vite'
import type { LoaderModule }    from 'vitepress'
import { describe, expect, it } from 'vitest'

import { publicDir } from '../../../../../docs/.vitepress/lib/shared/site/paths.ts'

const LOADER = new URL('../../../../../docs/.vitepress/theme/components/reproduce/suite.data.ts', import.meta.url)

describe('the loader the Run the Suite step reads', () => {
  it('reads the results the pages build publishes into the public folder', async () => {
    const { config } = (await loadConfigFromFile({ command: 'build', mode: 'test' }, LOADER.pathname))!
    expect((config as LoaderModule).watch).toStrictEqual([path.join(publicDir(import.meta.url), 'suite.json')])
  })
})
