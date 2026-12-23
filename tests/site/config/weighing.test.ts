import { describe, expect, it, vi } from 'vitest'

import { execFileSync } from 'node:child_process'
import path from 'node:path'

import type { Weighed } from '../../../docs/.vitepress/lib/config/weighing.ts'
import { siteDir } from '../../../docs/.vitepress/lib/shared/site/paths.ts'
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
  configResolved: (config: { vitepress?: { configDeps: string[]; srcDir?: string } }) => void
  generateBundle: (this: unknown, options: unknown, bundle: Record<string, unknown>) => void
  outputOptions: (options: Record<string, unknown>) => {
    codeSplitting: { groups: { name: (id: string) => string; test: RegExp }[] }
  }
}

/**
 * The module of the ring map, which the registry's `ring` reaches.
 */
const RING = scan.reached.ring!.find(id => id.endsWith('map.tsx'))!

/**
 * Runs the client's build over the app, its framework, the switch the layout
 * loads on every page, the schedule page, the front page and its layout, the
 * not-found page and the chunk it imports, the ring map's chunk and the chunk
 * it imports, and the schedule's data, and reads back each file the plugin
 * writes under its name, each JSON file parsed.
 */
const emitted = (config: Parameters<typeof hooks.configResolved>[0]): Record<string, unknown> => {
  const emitFile = vi.fn<(file: { fileName: string; source: string }) => void>()
  hooks.configResolved(config)
  const chunks = CHUNKS.map(
    chunk => [chunk.fileName, { isEntry: false, moduleIds: [], type: 'chunk', ...chunk }] as const
  )
  hooks.generateBundle.call(
    { emitFile, environment: { name: 'client' } },
    {},
    Object.fromEntries([...chunks, ['style.css', { fileName: 'style.css', type: 'asset' }] as const])
  )
  return Object.fromEntries(
    emitFile.mock.calls.map(([file]) => [
      file.fileName,
      file.fileName.endsWith('.json') ? (JSON.parse(file.source) as unknown) : file.source
    ])
  )
}

const CHUNKS = [
  { facadeModuleId: '/site/.vitepress/app.js', fileName: 'assets/app.js', imports: [FRAMEWORK], isEntry: true },
  { facadeModuleId: null, fileName: FRAMEWORK, imports: [] },
  {
    facadeModuleId: '/site/methods/schedule.md',
    fileName: 'assets/methods_schedule.md.js',
    imports: [FRAMEWORK],
    isEntry: true
  },
  { facadeModuleId: '/site/index.md', fileName: 'assets/index.md.js', imports: [FRAMEWORK], isEntry: true },
  {
    facadeModuleId: '/site/.vitepress/theme/components/layout/home.tsx',
    fileName: 'assets/chunks/home.js',
    imports: [FRAMEWORK],
    moduleIds: ['/site/.vitepress/theme/components/layout/home.tsx']
  },
  {
    facadeModuleId: null,
    fileName: 'assets/chunks/not-found.js',
    imports: ['assets/chunks/orbit.js'],
    moduleIds: ['/site/.vitepress/theme/components/orbit/not-found.tsx']
  },
  { facadeModuleId: null, fileName: 'assets/chunks/orbit.js', imports: [FRAMEWORK] },
  {
    facadeModuleId: null,
    fileName: 'assets/chunks/motion.js',
    imports: [FRAMEWORK],
    moduleIds: ['/site/.vitepress/theme/components/layout/motion.tsx']
  },
  { facadeModuleId: RING, fileName: 'assets/chunks/map.js', imports: ['assets/chunks/plate.js'], moduleIds: [RING] },
  { facadeModuleId: null, fileName: 'assets/chunks/plate.js', imports: [FRAMEWORK] },
  {
    facadeModuleId: null,
    fileName: 'assets/chunks/schedule.js',
    imports: [],
    moduleIds: [rendered('schedule.json')]
  },
  {
    facadeModuleId: '/site/background/talk.md',
    fileName: 'assets/background_talk.md.js',
    imports: [FRAMEWORK],
    isEntry: true
  },
  {
    facadeModuleId: null,
    fileName: 'assets/chunks/readers.js',
    imports: [],
    moduleIds: ['/site/classroom/presentations/2.0/slides/readers.ts']
  },
  {
    facadeModuleId: null,
    fileName: 'assets/chunks/player.js',
    imports: [],
    moduleIds: ['/site/.vitepress/theme/components/talk/talk.tsx']
  },
  {
    facadeModuleId: null,
    fileName: 'assets/chunks/opening.js',
    imports: [],
    moduleIds: ['/site/classroom/presentations/2.0/slides/opening.ts']
  },
  { facadeModuleId: null, fileName: 'assets/chunks/talk.js', imports: [], moduleIds: [rendered('talk.json')] }
]

describe('the plugin weighing each visual’s chunks', () => {
  it('names the commit the checkout holds beside the client’s build', () => {
    expect(emitted({}).commit).toBe(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }))
  })

  it.each([
    { given: undefined, kept: 0 },
    { given: { groups: [{ name: 'theme' }] }, kept: 1 }
  ])(
    'sets each data file in a chunk of its own named for it, ahead of the $kept groups the build sets',
    ({ given, kept }) => {
      const { groups } = hooks.outputOptions({ codeSplitting: given }).codeSplitting
      expect([
        groups.length,
        groups[0]!.test.test(rendered('schedule.json')),
        groups[0]!.test.test(rendered('palette.json')),
        groups[0]!.name(rendered('example.json'))
      ]).toStrictEqual([kept + 1, true, false, 'example'])
    }
  )

  it.each([
    {
      card: ['docs/.vitepress/lib/rendered/schedule.json'],
      config: { vitepress: { configDeps: [rendered('schedule.json'), rendered('example.json')] } }
    },
    { card: [], config: {} }
  ])(
    'writes the files each visual stands in beside the client’s build, its page, its chunk, its data’s chunk, and its card, drawn from $card',
    ({ card, config }) => {
      const files = emitted(config)['visuals.json'] as Weighed
      expect([Object.keys(files).length, files.ring]).toStrictEqual([
        built.visuals.length,
        {
          card: card,
          data: ['assets/chunks/schedule.js'],
          files: [
            'methods/schedule.html',
            'assets/chunks/map.js',
            'assets/chunks/schedule.js',
            'reproduce/sandbox/ring.html',
            'reproduce/sandbox/ring.png',
            'reproduce/sandbox/ring.webp'
          ]
        }
      ])
    }
  )
})

describe('the plugin weighing a first load', () => {
  it(
    'writes the files a first load runs, the entry every page loads with the layout’s own parts, each page’s own, ' +
      'its lean copy, its layout, and each visual it draws with every chunk it imports, the talk page’s player and ' +
      'first two slides but no data a later one reads, and the not-found page’s',
    () => {
      const motion = 'assets/chunks/motion.js'
      expect(emitted({ vitepress: { configDeps: [], srcDir: '/site' } })['loads.json']).toStrictEqual({
        entry: ['assets/app.js', FRAMEWORK, motion],
        pages: {
          '404.html': ['assets/app.js', FRAMEWORK, motion, 'assets/chunks/not-found.js', 'assets/chunks/orbit.js'],
          'background/talk.html': [
            'assets/app.js',
            'assets/background_talk.md.lean.js',
            FRAMEWORK,
            motion,
            'assets/chunks/opening.js',
            'assets/chunks/player.js',
            'assets/chunks/readers.js'
          ],
          'index.html': [
            'assets/app.js',
            FRAMEWORK,
            'assets/chunks/home.js',
            motion,
            'assets/chunks/schedule.js',
            'assets/index.md.lean.js'
          ],
          'methods/schedule.html': [
            'assets/app.js',
            FRAMEWORK,
            'assets/chunks/map.js',
            motion,
            'assets/chunks/plate.js',
            'assets/chunks/schedule.js',
            'assets/methods_schedule.md.lean.js'
          ]
        }
      })
    }
  )
})

describe('the plugin on the server’s build', () => {
  it('writes nothing beside the server’s build', () => {
    const emitFile = vi.fn<() => void>()
    hooks.generateBundle.call({ emitFile, environment: { name: 'ssr' } }, {}, {})
    expect(emitFile).not.toHaveBeenCalled()
  })
})
