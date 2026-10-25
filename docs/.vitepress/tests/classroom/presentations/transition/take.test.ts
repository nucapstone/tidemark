// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { away, take } from '../../../../../classroom/presentations/transition/take.ts'
import { node }       from '../../../../lib/shared/drawing/svg.ts'
import { cubicInOut } from '../../../../lib/shared/drawing/timing.ts'

/**
 * A layer holding a slide's drawing, as a transition reads it.
 */
function layer(): HTMLElement {
  const held = document.createElement('div')
  node('svg', { class: 'tk-slide' }, held)
  return held
}

describe('a transition’s take', () => {
  it('falls back to the next slide fading in where a slide has changed past reading', () => {
    const veil                 = node('svg')
    const [incoming, outgoing] = [layer(), layer()]
    const moment               = take({
      build    : () => { throw new Error('the slide changed') },
      cue      : 'gap',
      cueAt    : 0,
      duration : 1000,
      name     : 'Broken'
    }).draw(veil)
    moment(0.5, incoming, outgoing)
    const halfway = incoming.style.opacity
    moment(0.75, incoming, outgoing)
    expect([halfway, incoming.style.opacity]).toStrictEqual(['0.5', cubicInOut(0.75).toFixed(3)])
  })

  it('hides only a part of either slide, passing over anything else', () => {
    const part = document.createElement('p')
    away(null)
    away(part, false, 0.4)
    expect(part.style.opacity).toBe('0.4')
  })
})
