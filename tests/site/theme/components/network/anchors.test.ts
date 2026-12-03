// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { LENGTH_ORDER, lettered }  from '../../../../../docs/.vitepress/lib/shared/drawing/letters.ts'
import * as paint                  from '../../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { anchors }                 from '../../../../../docs/.vitepress/theme/components/network/anchors.tsx'
import { attributeOf, elementsIn } from '../../../common/harness/markup.ts'
import { test }                    from '../../../common/harness/mounting.ts'

describe('the anchors', () => {
  const panels = mount({ render: anchors }).findAll('.tr > div')

  test('sets two panels, each with its own row of the key beneath it', () => {
    expect(panels.map(panel => panel.get('i + p > span').text()))
      .toStrictEqual(['Where a pass crosses an anchor', 'Where a gauge meets its survey'])
  })

  test.each([0, 1])('resolves every reference in panel %i to an id the panel itself declares', index => {
    const held = elementsIn(panels[index]!.html())
    const ids  = new Set(held.map(one => attributeOf(one.node, 'id')).filter(Boolean))
    const used = [...panels[index]!.html().matchAll(/url\(#([^)]+)\)/gu)].map(([, id]) => id)
    expect(used.length).toBeGreaterThan(0)
    expect(used.filter(id => !ids.has(id))).toStrictEqual([])
  })

  test('draws the chain at an anchor with all three lengths solid, and no pin, leg, or offset', () => {
    const anchored = panels[0]!
    expect(anchored.findAll('.tr-unknown')).toHaveLength(0)
    expect(LENGTH_ORDER.map(letter => anchored.findAll(`.${paint.tone(letter)}`).length))
      .toStrictEqual([1, 1, 1])
    expect(anchored.findAll('.tr-pin, .tr-leg')).toHaveLength(0)
  })

  test('draws the surveyed gauge as its solid sum carrying the survey’s band', () => {
    const surveyed = panels[1]!
    expect(surveyed.findAll(`.${paint.tone('h')}, .${paint.tone('d')}`)).toHaveLength(0)
    expect(surveyed.findAll(`.${paint.tone('z')} .tr-band`)).toHaveLength(1)
    expect(surveyed.findAll('.tr-unknown')).toHaveLength(0)
  })

  test('says in the key what the two miss by, and that a survey is held aside as the judge', () => {
    expect(panels[0]!.get('i + p + p').text()).toContain('how far that pass’s own height is off')
    expect(panels[1]!.get('i + p + p').text()).toContain('held aside as the judge')
  })

  test('sets each length the key names at an anchor as a page sets it', () => {
    expect(panels[0]!.findAll('i + p + p var').map(one => [one.text(), one.classes().join(' ')]))
      .toStrictEqual((['z', 'h', 'd'] as const).map(letter => [letter, lettered(letter)]))
  })
})
