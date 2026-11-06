import { describe, expect, it, vi } from 'vitest'

import path from 'node:path'

import { siteDir }              from '../../lib/shared/site/paths.ts'
import { built, scan, weighed } from '../common/sandbox/built.ts'

const rendered = (name: string): string => path.join(siteDir(import.meta.url), 'lib', 'rendered', name)

describe('the plugin weighing each visual’s chunks', () => {
  const hooks = weighed as unknown as {
    configResolved : (config: { vitepress?: { configDeps: string[] } }) => void
    generateBundle : (this: unknown, options: unknown, bundle: Record<string, unknown>) => void
    outputOptions  : (options: Record<string, unknown>) => { codeSplitting: { groups: { name: (id: string) => string, test: RegExp }[] } }
  }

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
    const emitFile = vi.fn<(file: { source: string }) => void>()
    const ring     = scan.reached.ring!.find(id => id.endsWith('map.tsx'))!
    hooks.configResolved(config)
    hooks.generateBundle.call({ emitFile, environment: { name: 'client' } }, {}, {
      'assets/chunks/map.js'      : { facadeModuleId: ring, fileName: 'assets/chunks/map.js', moduleIds: [ring], type: 'chunk' },
      'assets/chunks/schedule.js' : { facadeModuleId: null, fileName: 'assets/chunks/schedule.js', moduleIds: [rendered('schedule.json')], type: 'chunk' },
      'style.css'                 : { fileName: 'style.css', type: 'asset' }
    })
    const files = JSON.parse(emitFile.mock.lastCall![0].source) as Record<string, { card: string[], data: string[], files: string[] }>
    expect([Object.keys(files).length, files.ring]).toStrictEqual([built.visuals.length, {
      card  : card,
      data  : ['assets/chunks/schedule.js'],
      files : ['methods/schedule.html', 'assets/chunks/map.js', 'assets/chunks/schedule.js', 'reproduce/sandbox/ring.html',
        'reproduce/sandbox/ring.png', 'reproduce/sandbox/ring.webp']
    }])
  })

  it('writes nothing beside the server’s build', () => {
    const emitFile = vi.fn<() => void>()
    hooks.generateBundle.call({ emitFile, environment: { name: 'ssr' } }, {}, {})
    expect(emitFile).not.toHaveBeenCalled()
  })
})
