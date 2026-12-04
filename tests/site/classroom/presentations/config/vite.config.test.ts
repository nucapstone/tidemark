import path from 'node:path'

import { type Plugin, resolveConfig, runnerImport } from 'vite'
import { afterAll, describe, expect, it, vi }       from 'vitest'

import { TALK } from '../../../../../docs/classroom/presentations/1.0/talk/talk.ts'
import config   from '../../../../../docs/classroom/presentations/config/vite.config.ts'

/**
 * A plugin's `generateBundle` hook, called with the context a test hands it.
 */
type Bundler = (this: unknown) => Promise<void> | void

const ROOT = path.resolve(import.meta.dirname, '../../../../..')

/**
 * The `generateBundle` hook of the plugin named `name` the configuration
 * builds every talk with.
 */
const bundlerOf = (name: string): Bundler =>
  (config.plugins as Plugin[]).find(plugin => plugin.name === name)!.generateBundle as unknown as Bundler

vi.hoisted(() => vi.resetModules())
vi.mock('vite', async original => ({
  ...await original<typeof import('vite')>(),
  runnerImport: vi.fn<typeof runnerImport>()
}))

// A worker shares its modules across files, so each mock and the modules bound to it go once the file ends.
afterAll(() => {
  vi.doUnmock('vite')
  vi.resetModules()
})

describe('the list of what a build read', () => {
  it('names every sheet a build can inline and every file a sheet takes utilities from', async () => {
    const bundled  = bundlerOf('tidemark-talk-read')
    const emitFile = vi.fn<(file: { source: string }) => void>()
    const modules  = [path.join(ROOT, 'docs/classroom/presentations/1.0/index.ts')]
    await bundled.call({ emitFile, getModuleIds: () => modules.values() })
    expect(JSON.parse(emitFile.mock.calls[0]![0].source)).toEqual(expect.arrayContaining([
      'docs/.vitepress/theme/shared/*.tsx',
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

describe('the slides a build writes', () => {
  it('lists the beats of each slide of the talk Vite’s module runner reads from the build’s root, in order', async () => {
    const bundled  = bundlerOf('tidemark-talk-slides')
    const emitFile = vi.fn<(file: { fileName: string, source: string }) => void>()
    const root     = path.join(ROOT, 'docs/classroom/presentations/1.0')
    vi.mocked(runnerImport).mockResolvedValueOnce({ dependencies: [], module: { TALK } })
    await bundled.call({ emitFile, environment: { config: { define: config.define, root } } })
    expect(runnerImport).toHaveBeenCalledWith(path.join(root, 'talk/talk.ts'), {
      define   : config.define,
      logLevel : 'silent',
      root
    })
    const [{ fileName, source }] = emitFile.mock.calls[0]!
    expect(fileName).toBe('slides.json')
    expect(JSON.parse(source)).toStrictEqual(TALK.slides.map(({ slide }) => slide.beats))
  })
})
