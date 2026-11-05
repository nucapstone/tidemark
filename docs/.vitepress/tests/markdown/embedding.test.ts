import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { embedDrawings, embedSandbox }         from '../../lib/markdown/embedding.ts'
import { PLATE_MARK }                            from '../../lib/shared/drawing/paint.ts'
import { SANDBOX_PAGE, SANDBOX_ROUTE, liftedOn } from '../../lib/shared/sandbox/cabinet.ts'
import { pagesDir }                              from '../../lib/shared/site/paths.ts'
import * as markup                               from '../common/harness/markup.ts'
import { renderer }                              from '../common/site/renderer.ts'

const md = await renderer(embedDrawings, embedSandbox)

const imaged = (src: string, alt: string): (string | undefined)[] => {
  const image = root(src, alt)
  return [image.tag, markup.attributeOf(image, 'src'), markup.attributeOf(image, 'alt')]
}

const render = (src: string, alt: string): string => md.renderInline(`![${alt}](${src})`)

const root = (src: string, alt: string): markup.Held['node'] =>
  markup.elementsIn(render(src, alt))[0]!.node

describe('drawing each figure into the page that embeds it', () => {
  it('draws the figure itself where a page names one', () => {
    const drawn = root('../figures/error_gauge.svg', 'The gauge and its cone')
    expect(drawn.tag).toBe('svg')
    expect(markup.classesOf(drawn)).toStrictEqual([PLATE_MARK, 'tr'])
  })

  it('gives the drawing the words the page wrote for it', () => {
    const drawn = root('../figures/error_water.svg', 'The water between the readings')
    expect(markup.attributeOf(drawn, 'aria-label')).toBe('The water between the readings')
  })

  it('lays the paper the drawing sits on inside the plate, and trims it to that paper', () => {
    const drawn = render('../figures/error_height.svg', 'The height it was installed at')
    expect(markup.nested(drawn, PLATE_MARK, 'tr-paper')).toBe(true)
    expect(markup.elementsIn(drawn).map(one => markup.attributeOf(one.node, 'clip-path')))
      .toContain('url(#tr-paper)')
  })

  it('carries no stylesheet of its own, since the site serves the one that paints it', () => {
    const drawn = render('../figures/error_sources.svg', 'All four sources')
    expect(markup.elementsIn(drawn).map(one => one.node.tag)).not.toContain('style')
  })

  it('sets no width or height, so the theme sizes it to the page’s text column', () => {
    const drawn = root('../figures/measurement_sum.svg', 'The three lengths')
    expect([markup.attributeOf(drawn, 'width'), markup.attributeOf(drawn, 'height')])
      .toStrictEqual([undefined, undefined])
  })

  it('keeps the drawing its own label where the page supplies none', () => {
    expect(markup.attributeOf(root('../figures/error_gauge.svg', ''), 'aria-label'))
      .toContain('A satellite images')
  })

  it('leaves an image naming no drawing to the rule it wrapped', () => {
    expect(imaged('../assets/title.svg', 'tidemark'))
      .toStrictEqual(['img', '../assets/title.svg', 'tidemark'])
  })

  it('leaves an image carrying no source at all to the rule it wrapped', () => {
    expect(imaged('', '')).toStrictEqual(['img', '', ''])
  })
})

/**
 * The markup the renderer writes for a page carrying a heading and a
 * paragraph, read as the page `relativePath` names, built from the file
 * `built` names, beside each script it sets apart for the page's component.
 */
function rendered(relativePath: string, built = relativePath): { html: string, scripts: string[] } {
  const env  = { realPath: path.join(pagesDir(import.meta.url), built), relativePath } as Record<string, unknown>
  const html = md.render('# The Sandbox\n\nIts words.\n', env)
  return { html, scripts: (env.sfcBlocks as { scripts: { content: string }[] }).scripts.map(script => script.content) }
}

describe('embedding the sandbox’s own page in each page its route builds', () => {
  it('renders the sandbox’s own page, imported as the component its file compiles to', () => {
    expect(rendered(liftedOn({ key: 'ring' }), SANDBOX_ROUTE)).toStrictEqual({
      html    : '<Sandbox />\n',
      scripts : [`<script setup>\nimport Sandbox from './${path.basename(SANDBOX_PAGE)}'\n</script>`]
    })
  })

  it.each([SANDBOX_PAGE, 'reproduce/clone.md'])('leaves %s as its words read', page => {
    const { html, scripts } = rendered(page)
    expect([html.startsWith('<h1 id="the-sandbox"'), html.endsWith('<p>Its words.</p>\n'), scripts])
      .toStrictEqual([true, true, []])
  })
})
