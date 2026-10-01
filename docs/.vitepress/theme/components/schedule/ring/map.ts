import { type SlotsType, type VNode, defineComponent, h, ref } from 'vue'

import * as network                 from '../../../../lib/shared/schedule/network.ts'
import * as schedule                from '../../../../lib/shared/schedule/schedule.ts'
import { Menu, type Offering }      from '../../../controls/menu.ts'
import { everyValue }               from '../../../controls/values.ts'
import { offered, toneOf }          from '../places.ts'
import { type Held, RingChart }     from './chart.ts'
import { NetworkChart, networkKey } from './network.ts'

/**
 * The heading the menu opens on, offering the whole network ahead of every
 * place.
 */
const WHOLE: Offering = {
  label   : 'The network',
  options : [{ key: network.NETWORK, label: 'Every gauge', mark: network.bandMark(), tone: 'tm-ring-whole' }]
}

/**
 * A small arrow along a pass's heading, which turns with the heading since
 * the plate keeps north up.
 */
const arrow = (pass: schedule.Pass): VNode => h('svg', {
  'aria-hidden' : 'true',
  'class'       : 'tm-ring-arrow',
  'viewBox'     : '0 0 12 12'
}, [h('path', { d: 'M6 1.2 9.6 10.4 6 8.2 2.4 10.4Z', transform: `rotate(${pass.heading} 6 6)` })])

/**
 * The words a list row reads under, naming the pass, the way it flew, and how
 * far its track runs from the gauge and on which side.
 */
function heard(pass: schedule.Pass, side: schedule.Side): string {
  const way = schedule.northbound(pass) ? 'northbound' : 'southbound'
  const gap = schedule.covering(side) ? '' : ', in the gap'
  return `Pass ${pass.number}, ${way}, its track ${schedule.kilometers(side)} km from the gauge, `
       + `which sits to its ${schedule.sideOf(side)}${gap}`
}

/**
 * Every pass whose track runs within 60 km of the picked place, each as a row
 * naming the pass and the way it flew, a bar from the track out to the
 * swath's edge with the gap hatched and a dot where the place sits, and the
 * distance. The passes covering the place come first and those leaving it in
 * the gap after them, each set under its own heading.
 */
function sides(held: Held, focus: (pass?: number) => void): VNode {
  const row = (side: schedule.Side): VNode => {
    const pass = schedule.PASSES.get(side.pass_number)!
    const at   = Math.abs(side.cross_track_distance) / schedule.SWATH.outer
    const gap  = !schedule.covering(side)
    return h('button', {
      'aria-label'     : heard(pass, side),
      'class'          : ['tm-ring-row', { 'tm-ring-gap': gap, 'tm-ring-hot': held.focused === pass.number }],
      'data-pass'      : pass.number,
      'onBlur'         : () => { focus() },
      'onClick'        : () => { focus(pass.number) },
      'onFocus'        : () => { focus(pass.number) },
      'onPointerenter' : () => { focus(pass.number) },
      'onPointerleave' : () => { focus() },
      'style'          : { '--tm-ring-at': `${(at * 100).toFixed(2)}%` },
      'type'           : 'button'
    }, [
      h('span', { class: 'tm-ring-pass' }, [String(pass.number), arrow(pass)]),
      h('span', { class: 'tm-ring-bar' }, [h('i', { class: 'tm-ring-dot' })]),
      h('span', { class: 'tm-ring-km' }, `${schedule.kilometers(side)} km`)
    ])
  }
  const set = (label: string, rows: readonly schedule.Side[]): VNode | null => rows.length === 0
    ? null
    : h('div', { 'aria-label': label, 'class': 'tm-ring-set', 'role': 'group' }, [
      h('span', { 'aria-hidden': 'true', 'class': 'tm-caps tm-ring-heading' }, label),
      ...rows.map(row)
    ])
  return h('div', {
    class : ['tm-ring-list', { 'tm-ring-focus': held.focused !== undefined }],
    style : { '--tm-ring-inner': `${(schedule.SWATH.inner / schedule.SWATH.outer * 100).toFixed(2)}%` }
  }, [
    set('Covered by', held.picked.sides.filter(side => schedule.covering(side))),
    set('In the gap of', held.picked.sides.filter(side => !schedule.covering(side)))
  ])
}

/**
 * Where a gauge sits across the swath of every pass that runs near it, opening
 * on the whole network beneath the half swaths of every pass that covers a
 * gauge, beside the key to its marks. Picking a place from the menu or on the
 * map draws the ring the two half swaths cover around it, beside a list of the
 * passes near it. The passes covering the place light up in the list and on
 * the map together, and pointing at a row picks out its track and the line
 * from the place to it, marked with the distance. The region's table stands
 * folded shut beneath the widget.
 */
export const RingMap = defineComponent({
  name  : 'RingMap',
  slots : Object as SlotsType<{ default?: () => VNode[] }>,

  setup(_, { slots }) {
    const groups    = [WHOLE, ...offered()]
    const focused   = ref<number>()
    const hovered   = ref<string>()
    const previewed = ref<string>()
    const station   = ref(network.NETWORK)
    const pick      = (key: string): void => {
      station.value = key
      focused.value = undefined
    }
    const onHover = (key?: string): void => { hovered.value = key }

    return () => {
      const shown = { hovered: hovered.value, previewed: previewed.value }
      const held: Held | undefined = station.value === network.NETWORK
        ? undefined
        : { ...shown, focused: focused.value, picked: schedule.placeOf(station.value) }
      return h('div', { class: ['tm-ring', held ? toneOf(held.picked) : 'tm-ring-whole'] }, [
        h('div', { class: 'tm-ring-frame' }, [
          h('div', { class: 'tm-ring-side' }, [
            h(Menu, {
              'groups'          : groups,
              'label'           : 'pick another gauge',
              'onUpdate:picked' : pick,
              'picked'          : station.value,
              'onPreview'       : (key?: string) => {
                previewed.value = key === network.NETWORK ? undefined : key
              }
            }),
            held ? sides(held, pass => { focused.value = pass }) : networkKey()
          ]),
          h('div', { class: 'tm-ring-map' }, [
            held
              ? h(RingChart, { held, onHover, onPick: pick })
              : h(NetworkChart, { ...shown, onHover, onPick: pick })
          ])
        ]),
        h('p', { 'aria-live': 'polite', 'class': 'visually-hidden' }, held
          ? schedule.sitting(held.picked)
          : network.NETWORK_SAID),
        everyValue(slots.default)
      ])
    }
  }
})
