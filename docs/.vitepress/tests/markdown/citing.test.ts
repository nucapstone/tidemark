import type { MarkdownRenderer } from 'vitepress'
import { describe, expect, it }  from 'vitest'

import { citeMark } from '../../lib/markdown/citing.ts'

/** A renderer that keeps whatever rule the mark installs, which is all this rule touches. */
function renderer(): MarkdownRenderer {
  return { renderer: { rules: {} } } as unknown as MarkdownRenderer
}

/** One reference as markdown-it-footnote hands it to the caption rule. */
const reference = (id: number, subId: number): unknown => [{ meta: { id, subId } }]

/** What a page prints for one reference to a study. */
function printed(id: number, subId: number): string {
  const md = renderer()
  citeMark(md)
  const rule = md.renderer.rules.footnote_caption as (tokens: unknown, index: number) => string
  return rule(reference(id, subId), 0)
}

describe('how a citation is numbered', () => {
  it('numbers the first study on a page as one, counting from the reader rather than the index', () => {
    expect(printed(0, 0)).toBe('[1]')
  })

  it('numbers a second reference to one study exactly as it numbered the first', () => {
    expect(printed(0, 1)).toBe(printed(0, 0))
    expect(printed(0, 5)).toBe('[1]')
  })

  it('keeps two studies apart, so a citation still says which one it points at', () => {
    expect(printed(1, 0)).toBe('[2]')
    expect(printed(2, 0)).toBe('[3]')
  })
})
