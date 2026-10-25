// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import title      from '../../../../../lib/rendered/title.json' with { type: 'json' }
import { Guides } from '../../../../../theme/components/identity/title/guides.ts'
import { test }   from '../../../../common/harness/mounting.ts'

/**
 * The class the file gives each part of the title, the monogram's halves
 * their own and every letter the other.
 */
const MARKED = { after: 'w', before: 'w', monogram: 'm' } as const

/**
 * The guides with the length at `at` in the order picked.
 */
const guiding = (at: number) => mount(Guides, { props: { picked: title.readings[at]!.key } })

describe('the guides on the title', () => {
  test('draws the file’s own outlines, leaving behind the sheet that would color the whole page', () => {
    const guides = guiding(0)
    expect(guides.find('style').exists()).toBe(false)
    expect(guides.findAll('.tm-title-word path').map(path => path.classes()[0]))
      .toStrictEqual(title.parts.map(part => MARKED[part as keyof typeof MARKED]))
  })

  test('draws a guide for every length, lighting only the one picked', () => {
    const guides = guiding(2)
    expect(guides.findAll('.tm-title-guide').map(guide => guide.attributes('data-key')))
      .toStrictEqual(title.readings.map(reading => reading.key))
    expect(guides.findAll('.tm-title-guide.tm-title-on').map(guide => guide.attributes('data-key')))
      .toStrictEqual([title.readings[2]!.key])
  })

  test.each(title.readings.map((reading, at) => ({ at, key: reading.key, outlines: reading.outlines })))(
    'sets back every outline the $key length is not read off',
    ({ at, outlines }) => {
      expect(guiding(at).findAll('.tm-title-word path').map(path => path.classes('tm-title-back')))
        .toStrictEqual(title.parts.map((_, place) => !outlines.includes(place)))
    }
  )

  test.each([
    { at: 5, ghosted: true  },
    { at: 6, ghosted: true  },
    { at: 1, ghosted: false }
  ])('outlines where the face would set the letters after the monogram at length $at: $ghosted', ({ at, ghosted }) => {
    expect(guiding(at).find('.tm-title-ghost').classes('tm-title-on')).toBe(ghosted)
  })

  test('outlines only the letters after the monogram, moved as far as the face would set them', () => {
    const ghost = guiding(5).find('.tm-title-ghost')
    expect(ghost.findAll('path')).toHaveLength(title.parts.filter(part => part === 'after').length)
    expect(ghost.attributes('transform')).toBe(`translate(${title.shift} 0)`)
  })
})
