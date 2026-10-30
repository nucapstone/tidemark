import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { OPENINGS }               from '../../lib/shared/site/content-schemas.ts'
import { FIGURES }                from '../../lib/config/figures.ts'
import { readOf, scanned }        from '../../lib/config/lineage.ts'
import { built, weighed }         from '../common/sandbox/built.ts'

/**
 * The folder `.vitepress` the registries sit under.
 */
const SITE = path.resolve(import.meta.dirname, '../..')
/**
 * The module graph of the site's own registries, built once.
 */
const SCAN = await scanned(SITE)

const rendered = (name: string): string => path.join(SITE, 'lib', 'rendered', name)

describe('the module graph of every registry a visual is drawn from', () => {
  it('traces every opening and every drawing the registries name to the modules drawing it, and what a spread writes', () => {
    const named = new Set([...OPENINGS, ...Object.keys(FIGURES)])
    expect(Object.keys(SCAN.reached).filter(key => !named.has(key))).toStrictEqual(['...'])
  })

  it('reads a drawing a spread into its registry writes through the bindings the spread reads, and no type', () => {
    expect(SCAN.reached['...']).toStrictEqual([path.join(SITE, 'lib/shared/drawing/paint.ts')])
  })

  it('traces an opening the theme loads apart from the page to the module its import names', () => {
    expect(SCAN.reached.ring).toContain(path.join(SITE, 'theme/components/schedule/ring/map.ts'))
  })

  it.each([
    { data: ['schedule.json', 'stations.json'], key: 'ring',     valued: true  },
    { data: ['example.json'],                   key: 'pass',     valued: false },
    { data: [],                                 key: 'palette',  valued: true  },
    { data: [],                                 key: 'identity', valued: false },
    { data: [],                                 key: 'error_gauge', valued: false },
    { data: ['schedule.json', 'stations.json'], key: 'network_map', valued: false }
  ])('reads $data for $key, which sets a values line: $valued', ({ data, key, valued }) => {
    expect(readOf(SCAN, key)).toStrictEqual({ data, valued })
  })

  it('reads nothing for a name no registry holds', () => {
    expect(readOf(SCAN, 'a drawing nothing defines')).toStrictEqual({ data: [], valued: false })
  })
})

describe('the plugin weighing each visual’s chunks', () => {
  const hooks = weighed as unknown as {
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

  it('writes the files each visual stands in beside the client’s build, its page, its chunk, its data’s chunk, and its card', () => {
    const emitFile = vi.fn<(file: { source: string }) => void>()
    const ring     = SCAN.reached.ring!.find(id => id.endsWith('map.ts'))!
    hooks.generateBundle.call({ emitFile, environment: { name: 'client' } }, {}, {
      'assets/chunks/map.js'      : { facadeModuleId: ring, fileName: 'assets/chunks/map.js', moduleIds: [ring], type: 'chunk' },
      'assets/chunks/schedule.js' : { facadeModuleId: null, fileName: 'assets/chunks/schedule.js', moduleIds: [rendered('schedule.json')], type: 'chunk' },
      'style.css'                 : { fileName: 'style.css', type: 'asset' }
    })
    const files = JSON.parse(emitFile.mock.lastCall![0].source) as Record<string, { data: string[], files: string[] }>
    expect([Object.keys(files).length, files.ring]).toStrictEqual([built.visuals.length, {
      data  : ['assets/chunks/schedule.js'],
      files : ['methods/schedule.html', 'assets/chunks/map.js', 'assets/chunks/schedule.js', 'reproduce/sandbox/ring.html',
        'reproduce/sandbox/ring.png']
    }])
  })

  it('writes nothing beside the server’s build', () => {
    const emitFile = vi.fn<() => void>()
    hooks.generateBundle.call({ emitFile, environment: { name: 'ssr' } }, {}, {})
    expect(emitFile).not.toHaveBeenCalled()
  })
})
