// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { lettered } from '../../../../lib/shared/drawing/letters.ts'
import { CADENCE }  from '../../../../lib/shared/network/schemas.ts'
import * as ways    from '../../../../theme/components/network/ways.ts'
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
  const cadence = mount({ render: ways.cadence })

  test('starts both lanes together at the day the gauge is installed', () => {
    expect(cadence.get('.tm-cadence-installed').text()).toBe('Gauge installed')
    expect(cadence.findAll('.tm-cadence-lane')).toHaveLength(2)
  })

  test('labels each lane in the page’s own words, so the words reflow rather than shrink', () => {
    expect(cadence.findAll('.tm-cadence-label').map(label => label.text()))
      .toStrictEqual(['A surveyuntil a crew can come', 'The satelliteon a fixed repeat'])
  })

  test('draws the survey’s wait with no end and no pass along it', () => {
    const survey = cadence.get('.tm-cadence-survey')
    expect(survey.findAll('.tm-cadence-wait')).toHaveLength(1)
    expect(survey.findAll('.tm-cadence-pass')).toHaveLength(0)
  })

  test('lays the strip key’s own pass at each repeat, and keeps the first few on a phone', () => {
    const passes = cadence.findAll('.tm-cadence-passes .tm-cadence-pass')
    expect(passes).toHaveLength(CADENCE.passes)
    expect(passes.filter(pass => !pass.classes('tm-cadence-late'))).toHaveLength(CADENCE.kept)
    expect(passes[0]!.html()).toContain('tr-track')
  })

  test('measures one repeat once, between the first two passes, in the words the two ways use', () => {
    const [said] = cadence.findAll('.tm-cadence-said')
    const lane   = [...cadence.get('.tm-cadence-passes').element.children]
    expect(cadence.findAll('.tm-cadence-said')).toHaveLength(1)
    expect(lane.indexOf(said!.element.parentElement!)).toBe(1)
    expect(mount({ render: ways.twoWays }).text()).toContain(`every ${said!.text()}`)
  })

  test('carries no caption restating what the lanes show', () => {
    expect(cadence.findAll('figcaption, .tm-cadence > p:last-child')).toHaveLength(0)
  })
})
