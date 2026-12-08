import fs   from 'node:fs'
import path from 'node:path'

import type { Plugin, ResolvedConfig }     from 'vite'
import type { SiteData, TransformContext } from 'vitepress'
import { describe, expect, it }            from 'vitest'

import { FORMULAS, Formulas, KATEX, SET } from '../../../docs/.vitepress/lib/config/formulas.ts'
import { test }                           from '../common/harness/checkout.ts'

const SITE = { base: '/tidemark/' } as SiteData

/**
 * What the plugin serves `FORMULAS` as, once Vite has resolved its
 * configuration for `command`.
 */
function served(command: ResolvedConfig['command']): unknown {
  const plugin = KATEX.plugin()
  plugin.configResolved({ command })
  return plugin.load(plugin.resolveId(FORMULAS)!)
}

/**
 * Writes the built site's files the plugin adds into `dir`, as the build of
 * the environment `name` does.
 */
function written(plugin: Plugin, dir: string, name: string): void {
  (plugin.writeBundle as (this: { environment: { name: string } }, options: { dir: string }) => void)
    .call({ environment: { name } }, { dir })
}

describe('KaTeX’s sheet', () => {
  it('lays the sheet KaTeX ships in the cascade layer every other sheet takes', () => {
    expect(KATEX.sheet).toMatch(/^\n@layer legacy \{\n@font-face\{/u)
  })

  it('names the sheet for what it holds, beside its faces', () => {
    expect(KATEX.href).toMatch(/^assets\/katex\/katex\.[0-9a-f]{8}\.css$/u)
    expect(new Formulas(`${KATEX.sheet} `, KATEX.faces).href).not.toBe(KATEX.href)
  })

  it.each([
    { content: `<p><span ${SET}"><span class="katex-mathml"></span></span></p>`, links: 1, says: 'a formula' },
    { content: `<p><span ${SET}-error">h +</span></p>`,                          links: 1, says: 'a formula KaTeX could not set' },
    { content: '<p>A pass gives the height.</p>',                                 links: 0, says: 'no formula' }
  ])('links the sheet from the head of a page setting $says $links times', ({ content, links }) => {
    expect(KATEX.head({ content, siteData: SITE } as TransformContext)).toStrictEqual(
      Array.from({ length: links }, () => ['link', { href: `/tidemark/${KATEX.href}`, rel: 'stylesheet' }]))
  })
})

describe('the module a page setting a formula imports', () => {
  it('awaits the sheet’s link in the build', () => {
    expect(served('build')).toMatch(new RegExp(`^import \\{ linked \\} from ".+/sheets\\.ts"\\nawait linked\\("/${RegExp.escape(KATEX.href)}"\\)\\n$`, 'u'))
  })

  it('imports the sheet KaTeX ships as any other under the server a page is edited through', () => {
    expect(served('serve')).toBe('import "katex/dist/katex.min.css"\n')
  })
})

describe('the files the build writes beside the site', () => {
  test('writes the sheet and every face it names into the client’s build alone', ({ checkout }) => {
    const { root } = checkout()
    const [client, server] = [path.join(root, 'client'), path.join(root, 'server')]
    written(KATEX.plugin(), client, 'client')
    written(KATEX.plugin(), server, 'ssr')
    const named = [...KATEX.sheet.matchAll(/url\((fonts\/[^)]+)\)/gu)].map(([, face]) => face!)
    expect(fs.readFileSync(path.join(client, KATEX.href), 'utf8')).toBe(KATEX.sheet)
    expect(named.filter(face => !fs.existsSync(path.join(client, path.dirname(KATEX.href), face)))).toStrictEqual([])
    expect(fs.existsSync(server)).toBe(false)
  })
})
