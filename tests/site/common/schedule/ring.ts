import { Menu }                   from '@tidemark/kit/controls'
import { DURATIONS }              from '@tidemark/kit/drawing'
import { type VueWrapper, mount } from '@vue/test-utils'
import { h, nextTick }            from 'vue'

import { NETWORK }       from '../../../../docs/.vitepress/lib/shared/schedule/network.ts'
import { PLATE }         from '../../../../docs/.vitepress/lib/shared/schedule/ring.ts'
import * as schedule     from '../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'
import { RingMap }       from '../../../../docs/.vitepress/theme/components/schedule/ring/map.tsx'
import { numbersOf }     from '../harness/markup.ts'
import { after, frames } from '../harness/mounting.ts'

/**
 * The place a ring map test picks where it names none.
 */
export const START = schedule.placeOf('Hohonu_tide_Port_Clyde_ME')

/**
 * The transform the map's coast is drawn in at this moment, as how far it is
 * carried across and down and how many times nearer it is seen.
 */
export const seen = (map: VueWrapper): number[] =>
  numbersOf(map.get('[data-plate] > g[transform]').attributes('transform'))

/**
 * Where a place stands in the window as the map shows it, with the plate laid
 * out one pixel to a unit from the window's corner, read through the transform
 * the coast is drawn in at that moment.
 */
function at(map: VueWrapper, place: schedule.Place) {
  const [x, y, k] = seen(map)
  const [px, py]  = PLATE.place(place)
  return { clientX: px * k! + x!, clientY: py * k! + y! }
}

/**
 * Moves the stopped clock `milliseconds` on and draws one frame, so a glide the
 * map started reaches wherever that much time takes it.
 */
export async function glided(milliseconds: number = DURATIONS.zoom): Promise<void> {
  await after(milliseconds)
  frames(1 / 60)
  await nextTick()
}

/**
 * The ring map on the page over a table standing for its region, opened on
 * `station` through its menu, with the plate laid out one pixel to a unit from
 * the window's corner, since happy-dom lays out nothing. `lay` lays out the
 * plate again once the map trades one view for the other.
 */
export async function ringed(station = START.station) {
  const map = mount(RingMap, {
    attachTo : document.body,
    slots    : { default: () => [h('table', 'every side')] }
  })
  await map.findComponent(Menu).vm.$emit('update:picked', station)
  if (station !== NETWORK) await glided()
  const laid = DOMRect.fromRect({ height: PLATE.height, width: PLATE.width, x: 0, y: 0 })
  const lay  = () => {
    const plate = map.find<SVGSVGElement>('[data-plate]')
    plate.element.getBoundingClientRect = () => laid
    return plate
  }
  return {
    lay,
    map,
    plate : lay(),
    point : (kind: string, place: schedule.Place, pointerType = 'mouse') =>
      lay().element.dispatchEvent(new PointerEvent(kind, { bubbles: true, ...at(map, place), pointerType })),
    rows  : () => map.findAll('button[data-pass]')
  }
}

