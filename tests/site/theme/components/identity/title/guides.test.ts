// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import title                from '../../../../../../docs/.vitepress/lib/rendered/title.json' with { type: 'json' }
import { Guides }           from '../../../../../../docs/.vitepress/theme/components/identity/title/guides.tsx'
import { overfineOn, test } from '../../../../common/harness/mounting.ts'

/**
 * The class the file gives each part of the title, the monogram's halves
 * their own and every letter the other.
 */
const MARKED = { after: 'w', before: 'w', monogram: 'm' } as const

/**
 * The guides with the length at `at` in the order picked.
 */
const guiding = (at: number) => mount(Guides, { props: { reading: title.readings[at]! } })

/**
 * Every outline of the name the guides draw, in the file's order.
 */
const outlinesOf = (guides: ReturnType<typeof guiding>) => guides.findAll('svg > g:nth-of-type(2) > path')

/**
 * The outlines of the letters after the monogram where the face would set them.
 */
const ghostOf = (guides: ReturnType<typeof guiding>) => guides.get('svg > g:first-of-type')

describe('the guides on the title', () => {
  test('draws the file’s own outlines, leaving behind the sheet that would color the whole page', () => {
    const guides = guiding(0)
    expect(guides.find('style').exists()).toBe(false)
    expect(outlinesOf(guides).map(path => path.classes()[0]))
      .toStrictEqual(title.parts.map(part => MARKED[part as keyof typeof MARKED]))
  })

  test('draws a guide for every length, lighting only the one picked', () => {
    const guides = guiding(2)
    expect(guides.findAll('[data-key]').map(guide => guide.attributes('data-key')))
      .toStrictEqual(title.readings.map(reading => reading.key))
    expect(guides.findAll('[data-key].opacity-100').map(guide => guide.attributes('data-key')))
      .toStrictEqual([title.readings[2]!.key])
  })

  test.each(title.readings.map((reading, at) => ({ at, key: reading.key, outlines: reading.outlines })))(
    'sets back every outline the $key length is not read off',
    ({ at, outlines }) => {
      expect(outlinesOf(guiding(at)).map(path => path.classes('opacity-16')))
        .toStrictEqual(title.parts.map((_, place) => !outlines.includes(place)))
    }
  )

  test.each([
    { at: 5, ghosted: true  },
    { at: 6, ghosted: true  },
    { at: 1, ghosted: false }
  ])('outlines where the face would set the letters after the monogram at length $at: $ghosted', ({ at, ghosted }) => {
    expect(ghostOf(guiding(at)).classes('opacity-100')).toBe(ghosted)
  })

  test('outlines only the letters after the monogram, moved as far as the face would set them', () => {
    const ghost = ghostOf(guiding(5))
    expect(ghost.findAll('path')).toHaveLength(title.parts.filter(part => part === 'after').length)
    expect(ghost.attributes('transform')).toBe(`translate(${title.shift} 0)`)
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(guiding(5))).toStrictEqual([])
  })
})
