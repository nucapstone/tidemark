import path from 'node:path'

import { type Plugin, resolveConfig } from 'vite'
import { describe, expect, it, vi }   from 'vitest'

import config from '../../../../../classroom/presentations/config/vite.config.ts'

const ROOT = path.resolve(import.meta.dirname, '../../../../../..')

describe('the list of what a build read', () => {
  it('names every sheet a build can inline and every file a sheet takes utilities from', () => {
    const read     = (config.plugins as Plugin[]).find(plugin => plugin.name === 'tidemark-talk-read')!
    const bundled  = read.generateBundle as unknown as (this: unknown) => void
    const emitFile = vi.fn<(file: { source: string }) => void>()
    const modules  = [path.join(ROOT, 'docs/classroom/presentations/1.0/index.ts')]
    bundled.call({ emitFile, getModuleIds: () => modules.values() })
    expect(JSON.parse(emitFile.mock.calls[0]![0].source)).toEqual(expect.arrayContaining([
      'docs/.vitepress/theme/components/identity/faces/faces.ts',
      'docs/.vitepress/theme/tailwind/site.css',
      'docs/classroom/presentations/1.0/index.ts',
      'docs/classroom/presentations/config/vite.config.ts',
      'docs/classroom/presentations/styles/1.0/slides/closing.css'
    ]))
  })
})

describe('the page a build writes', () => {
  it('links every file the build writes from the page’s own folder', async () => {
    const { base } = await resolveConfig({ base: config.base, configFile: false, logLevel: 'silent' }, 'build')
    expect(base).toBe('./')
  })
})
