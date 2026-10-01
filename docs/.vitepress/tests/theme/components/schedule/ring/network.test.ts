// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as gauges                  from '../../../../../lib/shared/gauges/stations.ts'
import * as schedule                from '../../../../../lib/shared/schedule/schedule.ts'
import { NetworkChart, networkKey } from '../../../../../theme/components/schedule/ring/network.ts'
import { test }                     from '../../../../common/mounting.ts'
import { markdownOf }               from '../../../../common/pages.ts'

/**
 * Each covered gauge's passes per cycle as the schedule page's table gives
 * them, under the gauge's name without the state.
 */
const TABLED = new Map(markdownOf('methods/schedule.md')
  .split('<!-- tidemark-schedule-looks -->')[1]!
  .split('\n')
  .filter(line => line.startsWith('| ') && !line.startsWith('| **'))
  .map(line => line.split(' | ').map(cell => cell.replaceAll('|', '').trim()))
  .map(cells => [gauges.namesOf({ name: cells[0]! }).name, cells.at(-1)!]))

describe('the network on the plate', () => {
  test.for(schedule.PLACES.filter(place => TABLED.has(place.name)).map(place => [place.title, place] as const))(
    'gives the passes per cycle of %s as the page’s table does', ([, place]) => {
      const chart = mount(NetworkChart, { props: { previewed: place.station } })
      expect(chart.findAll('.tm-ring-ghost text').at(1)!.text()).toBe(`${TABLED.get(place.name)} passes a cycle`)
    })

  test('names every covered gauge the page’s table lists', () => {
    expect(schedule.PLACES.filter(place => TABLED.has(place.name))).toHaveLength(TABLED.size)
  })

  test('names nothing while nothing is reached', () => {
    expect(mount(NetworkChart).findAll('text')).toHaveLength(0)
  })
})

describe('the key beside the network', () => {
  test('names each mark as the gauge map does, then the half swath', () => {
    const key = mount({ render: networkKey })
    expect(key.findAll('.tm-ring-key-row').map(row => row.text()))
      .toStrictEqual([...gauges.KEY.map(entry => entry.name), 'Half swath'])
  })
})
