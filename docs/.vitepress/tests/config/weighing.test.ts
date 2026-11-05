import { describe, expect, it, vi } from 'vitest'

import path from 'node:path'

import { siteDir }              from '../../lib/shared/site/paths.ts'
import { built, scan, weighed } from '../common/sandbox/built.ts'

/**
 * The chunk the app and every page import.
 */
const FRAMEWORK = 'assets/chunks/framework.js'

const rendered = (name: string): string => path.join(siteDir(import.meta.url), 'lib', 'rendered', name)

/**
 * The hooks the weighing's plugin runs, typed as a test calls them.
 */
const hooks = weighed as unknown as {
  configResolved : (config: { vitepress?: { configDeps: string[], srcDir?: string } }) => void
  generateBundle : (this: unknown, options: unknown, bundle: Record<string, unknown>) => void
  outputOptions  : (options: Record<string, unknown>) => { codeSplitting: { groups: { name: (id: string) => string, test: RegExp }[] } }
}

/**
 * Runs the client's build over the app, its framework, the schedule page, the
 * front page and its layout, the ring map's chunk, and the schedule's data, and reads back each file the
 * plugin writes under its name.
 */
const emitted = (config: Parameters<typeof hooks.configResolved>[0]): Record<string, unknown> => {
  const emitFile = vi.fn<(file: { fileName: string, source: string }) => void>()
  const ring     = scan.reached.ring!.find(id => id.endsWith('map.tsx'))!
  hooks.configResolved(config)
  const chunks   = [
    { facadeModuleId: '/site/.vitepress/app.js', fileName: 'assets/app.js', imports: [FRAMEWORK], isEntry: true },
    { facadeModuleId: null, fileName: FRAMEWORK, imports: [] },
    { facadeModuleId: '/site/methods/schedule.md', fileName: 'assets/methods_schedule.md.js', imports: [FRAMEWORK], isEntry: true },
    { facadeModuleId: '/site/index.md', fileName: 'assets/index.md.js', imports: [FRAMEWORK], isEntry: true },
    { facadeModuleId: '/site/.vitepress/theme/components/layout/home.tsx', fileName: 'assets/chunks/home.js', imports: [FRAMEWORK] },
    { facadeModuleId: ring, fileName: 'assets/chunks/map.js', imports: [], moduleIds: [ring] },
    { facadeModuleId: null, fileName: 'assets/chunks/schedule.js', imports: [], moduleIds: [rendered('schedule.json')] }
  ].map(chunk => [chunk.fileName, { isEntry: false, moduleIds: [], type: 'chunk', ...chunk }] as const)
  hooks.generateBundle.call({ emitFile, environment: { name: 'client' } }, {},
    Object.fromEntries([...chunks, ['style.css', { fileName: 'style.css', type: 'asset' }] as const]))
  return Object.fromEntries(emitFile.mock.calls.map(([file]) => [file.fileName, JSON.parse(file.source) as unknown]))
}

describe('the plugin weighing each visual’s chunks', () => {
  it.each([
    { given: undefined,                               kept: 0 },
    { given: { groups: [{ name: 'theme' }] },         kept: 1 }
  ])('sets each data file in a chunk of its own named for it, ahead of the $kept groups the build sets', ({ given, kept }) => {
    const { groups } = hooks.outputOptions({ codeSplitting: given }).codeSplitting
    expect([groups.length, groups[0]!.test.test(rendered('schedule.json')), groups[0]!.test.test(rendered('palette.json')),
      groups[0]!.name(rendered('example.json'))]).toStrictEqual([kept + 1, true, false, 'example'])
  })

  it.each([
    { card: ['docs/.vitepress/lib/rendered/schedule.json'], config: { vitepress: { configDeps: [rendered('schedule.json'), rendered('example.json')] } } },
    { card: [],                                            config: {}                                                                              }
  ])('writes the files each visual stands in beside the client’s build, its page, its chunk, its data’s chunk, and its card, drawn from $card', ({ card, config }) => {
    const files = emitted(config)['visuals.json'] as Record<string, { card: string[], data: string[], files: string[] }>
    expect([Object.keys(files).length, files.ring]).toStrictEqual([built.visuals.length, {
      card  : card,
      data  : ['assets/chunks/schedule.js'],
      files : ['methods/schedule.html', 'assets/chunks/map.js', 'assets/chunks/schedule.js', 'reproduce/sandbox/ring.html',
        'reproduce/sandbox/ring.png']
    }])
  })

  it('writes the files a first load runs, the entry every page loads and each page’s own, its lean copy, its layout, '
   + 'and each visual it draws', () => {
    const entry = ['assets/app.js', FRAMEWORK]
    expect(emitted({ vitepress: { configDeps: [], srcDir: '/site' } })['loads.json']).toStrictEqual({
      entry : entry,
      pages : {
        'index.html'           : [...entry, 'assets/chunks/home.js', 'assets/chunks/schedule.js', 'assets/index.md.lean.js'],
        'methods/schedule.html': [...entry, 'assets/chunks/map.js', 'assets/chunks/schedule.js', 'assets/methods_schedule.md.lean.js']
      }
    })
  })

  it('writes nothing beside the server’s build', () => {
    const emitFile = vi.fn<() => void>()
    hooks.generateBundle.call({ emitFile, environment: { name: 'ssr' } }, {}, {})
    expect(emitFile).not.toHaveBeenCalled()
  })
})
