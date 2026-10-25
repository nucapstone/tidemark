// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { backed, chip, heading, step } from '../../../../../classroom/presentations/stage/type.ts'
import { node }                        from '../../../../lib/shared/drawing/svg.ts'
import { BLANK, staged, staging }      from '../../../common/presentations/stage.ts'

describe('the stage’s type and chips', () => {
  it('sets a mark before a chip’s words where it carries one, its width making room for the mark', () => {
    const svg   = node('svg')
    const plain = chip(svg, 'tint', 0, 0, 'jybbs')
    const icon  = chip(svg, 'tint', 0, 0, 'jybbs', { icon: 'github' })
    const widened = Math.round(icon.width - plain.width)
    expect([svg.querySelectorAll('.tk-chip-icon').length, widened]).toStrictEqual([1, 35])
  })

  it('backs a lone line of words with a plate beside it, fitted to the words once the faces load', async () => {
    staging()
    const scene = staged(BLANK)
    const words = scene.text(100, 200, 'Thank you.')
    backed([words], [10, 5])
    await Promise.resolve()
    const plate = words.previousElementSibling!
    expect(['x', 'y', 'width', 'height'].map(name => plate.getAttribute(name))).toStrictEqual([
      '90', '179', '120', '30'
    ])
  })

  it('heads a slide with its title alone where it carries no kicker', () => {
    const scene = staged(BLANK)
    heading(scene, '', 'Closing')
    expect([...scene.svg.querySelectorAll('text')].map(text => text.textContent)).toStrictEqual(['Closing'])
  })

  it('throws on a step the site does not declare', () => {
    expect(() => step('spaces', 13)).toThrow('13 is not a declared step of spaces')
  })
})
