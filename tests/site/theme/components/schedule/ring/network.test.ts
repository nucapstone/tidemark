// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { keyMark }                     from '../../../../../../docs/.vitepress/lib/shared/gauges/map/pins.ts'
import * as gauges                     from '../../../../../../docs/.vitepress/lib/shared/gauges/map/stations.ts'
import * as network                    from '../../../../../../docs/.vitepress/lib/shared/schedule/network.ts'
import * as schedule                   from '../../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import { RingChart }                   from '../../../../../../docs/.vitepress/theme/components/schedule/ring/chart.tsx'
import { PAIRED, STEPPED, networkKey } from '../../../../../../docs/.vitepress/theme/components/schedule/ring/network.tsx'
import { test }                        from '../../../../common/harness/mounting.ts'
import { markdownOf }                  from '../../../../common/site/pages.ts'

/**
 * Each covered gauge's passes per cycle as the schedule page's table gives
 * them, under the gauge's name without the state.
 */
const TABLED = new Map(markdownOf('methods/schedule.md')
  .split('<!-- tidemark-schedule-looks -->')[1]!
  .split('<!-- /tidemark-schedule-looks -->')[0]!
  .split('\n')
  .filter(line => line.startsWith('| ') && !line.startsWith('| **'))
  .map(line => line.split(' | ').map(cell => cell.replaceAll('|', '').trim()))
  .map(cells => [gauges.namesOf({ name: cells[0]! }).name, cells.at(-1)!]))

/**
 * Every place the page's table lists.
 */
const LISTED = schedule.PLACES.filter(place => TABLED.has(place.name))

/**
 * Markup as the page writes it back once set inside an element, which closes
 * every element a builder writes self-closed.
 */
const serialized = (markup: string): string =>
  Object.assign(document.createElement('div'), { innerHTML: markup }).innerHTML

describe('the network on the plate', () => {
  test.for(LISTED.map(place => [place.title, place] as const))(
    'gives the passes per cycle of %s as the page’s table does', ([, place]) => {
      const chart = mount(RingChart, { props: { previewed: place.station } })
      expect(chart.findAll('[data-tag][data-reached="ghost"] span').at(1)!.text())
        .toBe(`${TABLED.get(place.name)} passes a cycle`)
    })

  test('names every covered gauge the page’s table lists', () => {
    expect(LISTED).toHaveLength(TABLED.size)
  })

  test('lays the coast on the water and the land the gauge map draws', () => {
    const chart = mount(RingChart)
    expect([chart.find('rect.tr-coast-sea').exists(), chart.find('path.tr-coast-land').exists()])
      .toStrictEqual([true, true])
  })

  test('names nothing while nothing is reached', () => {
    expect(mount(RingChart).findAll('text')).toHaveLength(0)
  })

  test('draws the half swaths through the steps filter it defines', () => {
    const chart = mount(RingChart)
    expect([chart.find('filter#tr-steps').exists(), chart.get('[data-halves] g').attributes('filter')])
      .toStrictEqual([true, 'url(#tr-steps)'])
    expect(chart.findAll('[data-halves] .tr-half')).toHaveLength(schedule.SWATHS.length)
  })
})

describe('the key in the network’s corner', () => {
  test('names each mark as the gauge map does, then the half swath', () => {
    const key = mount({ render: () => networkKey(true) })
    expect(key.findAll('.tm-mark-key-name').map(name => name.element.firstChild!.textContent))
      .toStrictEqual([...gauges.KEY.map(entry => entry.name), 'Half swath'])
    expect(key.findAll('.tm-mark-key-mark').map(mark => mark.element.innerHTML))
      .toStrictEqual([...gauges.KEY.map(entry => keyMark(entry.mark)), network.pairMark(PAIRED)].map(
        serialized
      ))
  })

  test('shows the half swath’s steps from one pass to four in place of its words', () => {
    const steps = mount({ render: () => networkKey(true) }).get('[data-steps]')
    expect([steps.findAll('b').map(count => count.text()), steps.text()]).toStrictEqual([['1', '4'], '14passes'])
    expect(steps.get('svg').element.outerHTML).toBe(serialized(network.stepsMark(STEPPED)))
  })
})
