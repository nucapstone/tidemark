// @vitest-environment happy-dom
import { cubicInOut, node }     from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { away, take } from '../../../../../docs/classroom/presentations/transition/take.ts'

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

  it.each([
    { during: '0', gone: false, own: '0' },
    { during: '0.3', gone: false, own: '0.6' },
    { during: '0.6', gone: true, own: '0.6' }
  ])('leaves a part its slide set at $own its own once it lands, gone: $gone', ({ during, gone, own }) => {
    const [incoming, outgoing] = [layer(), layer()]
    const part                 = node('g', {}, incoming.querySelector('svg')!)
    part.style.opacity         = own
    const moment               = take({
      build    : () => () => away(part, gone, 0.5),
      cue      : 'gap',
      cueAt    : 0,
      duration : 1000,
      name     : 'Fading'
    }).draw(node('svg'))
    moment(0.25, incoming, outgoing)
    moment(0.5, incoming, outgoing)
    const midway = part.style.opacity
    moment(1, incoming, outgoing)
    expect([midway, part.style.opacity, part.style.visibility]).toStrictEqual([during, own, ''])
  })

  it('hides only a part of either slide, passing over anything else', () => {
    const part = document.createElement('p')
    away(null)
    away(part, false, 0.4)
    expect(part.style.opacity).toBe('0.4')
  })
})
