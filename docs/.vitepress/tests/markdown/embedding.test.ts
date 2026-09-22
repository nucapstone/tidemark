import type { MarkdownRenderer } from 'vitepress'
import { describe, expect, it }  from 'vitest'

import { embedDrawings } from '../../lib/markdown/embedding.ts'
import { nested }        from '../common/markup.ts'
import { PLATE_MARK }    from '../../lib/shared/paint.ts'

/** What the renderer hands the rule, of which the rule reads the source and the alt text. */
const token = (src: string | null, alt: string) =>
  ({ attrGet: (name: string) => (name === 'src' ? src : null), content: alt })

/** The image rule the site installs, beside what the rule it wrapped was handed. */
function installed(): { fellBack: string[], render: (src: string | null, alt: string) => string } {
  const fellBack: string[] = []
  const md = {
    renderer: {
      rules: {
        image: (tokens: { attrGet: (name: string) => string | null }[], index: number): string => {
          fellBack.push(tokens[index]!.attrGet('src') ?? '')
          return '<img class="untouched">'
        }
      }
    }
  } as unknown as MarkdownRenderer

  embedDrawings(md)
  return {
    fellBack,
    render: (src, alt) =>
      md.renderer.rules.image!([token(src, alt)] as never, 0, {} as never, {}, {} as never)
  }
}

describe('drawing each figure into the page that embeds it', () => {
  it('draws the figure itself where a page names one', () => {
    const drawn = installed().render('../figures/error_gauge.svg', 'The gauge and its cone')
    expect(drawn.startsWith('<svg')).toBe(true)
    expect(drawn).toContain(`class="${PLATE_MARK} tr"`)
  })

  it('gives the drawing the words the page wrote for it', () => {
    const drawn = installed().render('../figures/error_water.svg', 'The water between the readings')
    expect(drawn).toContain('aria-label="The water between the readings"')
    expect(drawn).not.toContain('aria-label="A satellite images')
  })

  it('lays the paper the drawing sits on inside the plate, and trims it to that paper', () => {
    const drawn = installed().render('../figures/error_height.svg', 'The height it was installed at')
    expect(nested(drawn, PLATE_MARK, 'tr-paper')).toBe(true)
    expect(drawn).toContain('clip-path="url(#tr-paper)"')
  })

  it('carries no stylesheet of its own, since the site serves the one that paints it', () => {
    const drawn = installed().render('../figures/error_sources.svg', 'All four sources')
    expect(drawn).not.toContain('<style')
    expect(drawn).not.toContain('prefers-color-scheme')
  })

  it('sets no width or height, so the theme sizes it to the prose column', () => {
    const drawn = installed().render('../figures/measurement_sum.svg', 'The three lengths')
    expect(/<svg[^>]*\swidth="/u.test(drawn)).toBe(false)
  })

  it('keeps the drawing its own label where the page supplies none', () => {
    const drawn = installed().render('../figures/error_gauge.svg', '')
    expect(drawn).toContain('aria-label="A satellite images')
  })

  it('leaves an image naming no drawing to the rule it wrapped', () => {
    const rule = installed()
    expect(rule.render('../assets/title.svg', 'tidemark')).toBe('<img class="untouched">')
    expect(rule.fellBack).toStrictEqual(['../assets/title.svg'])
  })

  it('leaves an image carrying no source at all to the rule it wrapped', () => {
    const rule = installed()
    expect(rule.render(null, '')).toBe('<img class="untouched">')
    expect(rule.fellBack).toStrictEqual([''])
  })
})
