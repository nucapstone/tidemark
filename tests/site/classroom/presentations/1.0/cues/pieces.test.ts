// @vitest-environment happy-dom
import { node }                     from '@tidemark/kit/drawing'
import { describe, expect, it, vi } from 'vitest'

import { split }  from '../../../../../../docs/classroom/presentations/1.0/cues/pieces.ts'
import { seeded } from '../../../../../../docs/classroom/presentations/stage/random.ts'
import { laying } from '../../../../common/presentations/stage.ts'

describe('the pieces the closing cue melts', () => {
  it('splits only the words and marks that show, each letter that stands where its line set it', () => {
    laying()
    const svg   = node('svg', {}, document.body)
    const slide = node('g', {}, svg)
    node('text', { text: 'Hi m', x: 10, y: 20 }, slide)
    node('text', { style: 'visibility: hidden', text: 'Gone', x: 10, y: 60 }, slide)
    node('text', { style: 'opacity: 0', text: 'Faint', x: 10, y: 90 }, slide)
    node('text', { text: '  ', x: 10, y: 120 }, slide)
    node('path', { class: 'tk-github' }, node('g', {}, slide))
    node('path', { class: 'tk-horizon', d: 'M0 230H1600' }, slide)
    vi.mocked(SVGTextElement.prototype.getStartPositionOfChar).mockImplementationOnce(() => {
      throw new DOMException('Not laid out', 'IndexSizeError')
    })
    const pieces = split(svg, slide, node('g', {}, svg), seeded(1))
    expect(pieces.map(piece => piece.wrap.textContent)).toStrictEqual(['i', 'm', ''])
  })
})
