import fs from 'node:fs'
import path from 'node:path'

import type { BuildOptions, Connect, ResolveModulePreloadDependenciesFn } from 'vite'
import { describe, expect, it, vi } from 'vitest'

import { recorded, talkDefines } from '../../../docs/.vitepress/lib/config/recording.ts'
import { projectFacts } from '../../../docs/.vitepress/lib/shared/site/manifest.ts'
import { RECORDING } from '../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { TALK_SHEET, TRACKS } from '../../../docs/.vitepress/lib/shared/talk/recording/tracks.ts'
import { NAMES } from '../../../docs/.vitepress/theme/components/talk/stops.ts'
import { incomingRequest, test } from '../common/harness/checkout.ts'

type Written = (this: { environment: { name: string } }, options: { dir: string }) => Promise<void>

/**
 * What the server Vite runs while a page is edited answers `url` with under
 * the base `/tidemark/`, as the headers it set and the text it ended the
 * response on, empty where it passed the request on.
 */
function requested(url: string): Promise<{ body: unknown[]; header: unknown[] }> {
  let handle: Connect.NextHandleFunction | undefined
  const server = {
    config: { base: '/tidemark/' },
    middlewares: {
      use: (used: typeof handle) => {
        handle = used
      }
    }
  }
  ;(recorded(import.meta.url).configureServer as (server: never) => void)(server as never)
  return new Promise(settle => {
    const header: unknown[] = []
    const response: { end: (...body: unknown[]) => void; setHeader: (...set: unknown[]) => unknown } = {
      end: (...body) => {
        settle({ body, header })
      },
      setHeader: vi.fn<(...set: unknown[]) => unknown>((...set) => {
        header.push(...set)
        return response
      })
    }
    handle!(incomingRequest(url), response as never, () => {
      settle({ body: [], header })
    })
  })
}

describe("the recording's tracks", () => {
  it("serves the chapters titled by the talk's slides as WebVTT from the site's own origin", async () => {
    const { body, header } = await requested(`/tidemark/${TRACKS.chapters}`)
    expect(header).toStrictEqual(['Content-Type', 'text/vtt; charset=utf-8'])
    expect(String(body[0]).startsWith('WEBVTT\n\n1\n00:00:00.000 --> ')).toBe(true)
    expect(String(body[0])).toContain('\nOpening\n')
    expect(String(body[0]).match(/-->/gu)).toHaveLength(RECORDING.slides.length)
  })

  it('titles the chapters by the slides of the talk the page draws, which the recording names', async () => {
    const { body } = await requested(`/tidemark/${TRACKS.chapters}`)
    expect([...String(body[0]).matchAll(/-->.*\n(.*)\n/gu)].map(([, title]) => title)).toStrictEqual(NAMES)
  })

  it('serves the captions, a cue for each line of the transcript', async () => {
    const { body } = await requested(`/tidemark/${TRACKS.captions}`)
    expect(String(body[0]).match(/-->/gu)).toHaveLength(RECORDING.lines.length)
  })

  it('serves the compiled 2.0 talk sheet on its own with no undefined palette tokens', async () => {
    const { body, header } = await requested(`/tidemark/${TALK_SHEET}`)
    const css = String(body[0])
    expect(header).toStrictEqual(['Content-Type', 'text/css; charset=utf-8'])
    expect(css).toContain('.tk-frame')
    expect(css).toContain('.tk-is-toronto')
    expect(css).toContain('var(--tm-deep)')
    expect(css).not.toContain('@utility')
    expect(css).not.toMatch(/var\(--(?:toronto|toronto-text|apricot|celadon|tm-font-mono)\b/u)
  })

  it('orders the sublayers of `legacy` ahead of every rule in the talk sheet', async () => {
    const { body } = await requested(`/tidemark/${TALK_SHEET}`)
    expect(String(body[0])).toContain('@layer legacy {\n@layer theme, base, components, utilities;\n')
  })

  it("declares the handwriting's 400 weight alone in the talk sheet and sets slide 5's hand in it", async () => {
    const { body } = await requested(`/tidemark/${TALK_SHEET}`)
    const css = String(body[0])
    expect(css.match(/font-family:Kalam;font-weight:\d+/gu)).toStrictEqual(['font-family:Kalam;font-weight:400'])
    expect(css).toMatch(/\.tk-feedback \.tk-hand\s*\{[^}]*font-family:\s*Kalam/u)
  })

  it('passes on every request for anything but a track', async () => {
    expect(await requested('/tidemark/background/talk')).toStrictEqual({ body: [], header: [] })
  })
})

describe('the built recording tracks', () => {
  test("writes each track into the client's build alone", async ({ checkout }) => {
    const { root } = checkout()
    const [client, server] = [path.join(root, 'client'), path.join(root, 'server')]
    await Promise.all(
      (
        [
          [client, 'client'],
          [server, 'ssr']
        ] as const
      ).map(([dir, name]) =>
        (recorded(import.meta.url).writeBundle as Written).call({ environment: { name } }, { dir })
      )
    )
    expect(
      Object.values(TRACKS).map(file => fs.readFileSync(path.join(client, file), 'utf8').startsWith('WEBVTT'))
    ).toStrictEqual([true, true])
    expect(fs.existsSync(server)).toBe(false)
  })
})

describe('the facts the talk is built with', () => {
  it("defines the manifest's host and its repository as an owner and a name, no leading slash", () => {
    const defined = Object.fromEntries(
      Object.entries(talkDefines(import.meta.url)).map(([name, value]) => [name, JSON.parse(value) as string])
    )
    expect(defined['import.meta.env.TIDEMARK_HOST']).toBe(projectFacts(import.meta.url).host)
    expect(defined['import.meta.env.TIDEMARK_REPOSITORY']).toMatch(/^[^/]+\/[^/]+$/u)
  })
})

describe('what the talk’s player preloads', () => {
  const { build } = (recorded(import.meta.url).config as () => { build: BuildOptions })()
  const { resolveDependencies } = build.modulePreload as { resolveDependencies: ResolveModulePreloadDependenciesFn }

  it.each([
    ['assets/chunks/talk.BNbIBnPf.js', ['assets/talk.css']],
    ['assets/chunks/team.BNbIBnPf.js', ['assets/talk.css', 'assets/chunks/svg.js']]
  ])('preloads beside %s only what its own imports leave out', (file, kept) => {
    const deps = ['assets/talk.css', 'assets/chunks/svg.js']
    expect(resolveDependencies(file, deps, { hostId: 'theme.js', hostType: 'js' })).toStrictEqual(kept)
  })
})
