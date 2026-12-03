// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { lettered } from '../../../../../docs/.vitepress/lib/shared/drawing/letters.ts'
import { CADENCE }  from '../../../../../docs/.vitepress/lib/shared/network/schemas.ts'
import * as ways    from '../../../../../docs/.vitepress/theme/components/network/ways.tsx'
import { test }     from '../../../common/harness/mounting.ts'

describe('the identity', () => {
  const identity = mount({ render: ways.identity })

  test.each(['z', 'h', 'd'] as const)('sets %s as a page sets it, in the terms and the sentence', letter => {
    const set = identity.findAll('var').filter(one => one.text() === letter)
    expect(set.map(one => one.classes().slice(-2).join(' ')))
      .toStrictEqual([lettered(letter), lettered(letter)])
  })
})

describe('the cadence under the survey', () => {
  const cadence        = mount({ render: ways.cadence })
  const lanes          = cadence.findAll('[role="img"] > div')
  const [survey, kept] = lanes

  test('starts both lanes together at the day the gauge is installed', () => {
    expect(cadence.get('[role="img"] > p:first-child').text()).toBe('Gauge installed')
    expect(lanes).toHaveLength(2)
  })

  test('labels each lane in the page’s own words, so the words reflow rather than shrink', () => {
    expect(cadence.findAll('[role="img"] > p + p, [role="img"] > div + p').map(label => label.text()))
      .toStrictEqual(['A surveyuntil a crew can come', 'The satelliteon a fixed repeat'])
  })

  test('draws the survey’s wait with no end and no pass along it', () => {
    expect([survey!.element.children.length, survey!.html()]).toStrictEqual([1, expect.not.stringContaining('svg')])
  })

  test('lays the strip key’s own pass at each repeat, and keeps the first few on a phone', () => {
    const passes = kept!.findAll(':scope > span:has(> svg)')
    expect(passes).toHaveLength(CADENCE.passes)
    expect(passes.filter(pass => !pass.classes('max-40:hidden'))).toHaveLength(CADENCE.kept)
    expect(passes[0]!.html()).toContain('tr-track')
  })

  test('measures one repeat once, between the first two passes, in the words the two ways use', () => {
    const said = kept!.findAll('span > span').filter(one => one.text())
    expect(said).toHaveLength(1)
    expect([...kept!.element.children].indexOf(said[0]!.element.parentElement!)).toBe(1)
    expect(mount({ render: ways.twoWays }).text()).toContain(`every ${said[0]!.text()}`)
  })

  test('carries no caption restating what the lanes show', () => {
    expect(cadence.findAll('figcaption, [role="img"] > p:last-child')).toHaveLength(0)
  })
})

describe('the letters the identity sets', () => {
  test('leaves the face of each term’s letter to the letter’s own mark', () => {
    const letters = mount({ render: ways.identity }).findAll('[role="img"] + div var')
    expect(letters.flatMap(one => one.classes().filter(name => /^(font-|italic)/u.test(name)))).toStrictEqual([])
  })
})
