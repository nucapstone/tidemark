import { type VNode, h } from 'vue'

import * as network           from '../../../../lib/shared/schedule/network.ts'
import * as schedule          from '../../../../lib/shared/schedule/schedule.ts'
import { Menu, type Offered } from '../../../controls/menu.ts'
import { offered, toneOf }    from '../places.ts'
import type { Held }          from './picked.ts'

/**
 * What the column beside the map shows, meaning the place picked, if any, the
 * key the menu holds, and the place under the pointer, beside the calls made
 * when a reader points at a pass or a place, picks a place, or previews one in
 * the menu.
 */
export interface Siding {
  held?    : Held
  hovered? : string
  station  : string
  focus    : (pass?: number) => void
  hover    : (key?: string) => void
  pick     : (key: string) => void
  preview  : (key?: string) => void
}

/**
 * The places the menu offers, gathered under how many passes cover them.
 */
const GROUPS        = offered()
/**
 * What the chip shows on the whole network, which no row of the menu lists.
 */
const WHOLE: Offered = {
  key    : network.NETWORK,
  label  : 'Every gauge',
  mark   : network.pairMark(),
  prompt : 'Choose a gauge…',
  tone   : 'tm-ring-whole'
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
 * The menu's chip beside a cross that closes a picked place back to the whole
 * network, standing inside the chip's right end ahead of its caret.
 */
const chipped = (siding: Siding): VNode => h('div', { class: 'tm-ring-chip' }, [
  h(Menu, {
    'groups'          : GROUPS,
    'label'           : 'pick another gauge',
    'onUpdate:picked' : siding.pick,
    'picked'          : siding.station,
    'unpicked'        : WHOLE,
    'onPreview'       : siding.preview
  }),
  siding.held
    ? h('button', {
      'aria-label' : `Close ${siding.held.picked.title}, back to every gauge`,
      'class'      : 'tm-ring-close',
      'onClick'    : () => { siding.pick(network.NETWORK) },
      'type'       : 'button'
    }, [h('svg', { 'aria-hidden': 'true', 'viewBox': '0 0 10 10' }, [h('path', { d: 'M2 2l6 6M8 2 2 8' })])])
    : null
])

/**
 * One gathering of places under the count of pass numbers that cover each, a
 * dot for each in the hue of its kind, which names the place on the map while
 * a reader points at it or holds focus on it and picks the place when pressed.
 */
function gathering(group: schedule.Gathered, siding: Siding): VNode {
  const count = group.places[0]!.numbers.length
  const dot   = (place: schedule.Place): VNode => h('button', {
    'aria-label'     : `${place.name}, ${schedule.passesPerCycle(place)}`,
    'class'          : ['tm-ring-gauge', toneOf(place), {
      'tm-ring-near'    : place.station === siding.hovered,
      'tm-ring-retired' : place.kind === 'retired'
    }],
    'onBlur'         : () => { siding.hover() },
    'onClick'        : () => { siding.pick(place.station) },
    'onFocus'        : () => { siding.hover(place.station) },
    'onPointerenter' : () => { siding.hover(place.station) },
    'onPointerleave' : () => { siding.hover() },
    'type'           : 'button'
  })
  return h('div', {
    'aria-label' : group.label,
    'class'      : ['tm-ring-gathering', { 'tm-ring-none': count === 0 }],
    'role'       : 'group'
  }, [
    h('span', { 'aria-hidden': 'true', 'class': 'tm-ring-count' }, String(count)),
    h('span', { class: 'tm-ring-gauges' }, group.places.map(dot))
  ])
}

/**
 * Every place gathered under how many pass numbers cover it, the most first.
 */
const gathered = (siding: Siding): VNode => h('div', { class: 'tm-ring-gathered', key: network.NETWORK }, [
  h('span', { 'aria-hidden': 'true', 'class': 'tm-caps tm-ring-heading' }, 'Pass numbers over each gauge'),
  ...schedule.gathered().map(group => gathering(group, siding))
])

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
    return h('button', {
      'aria-label'     : heard(pass, side),
      'class'          : ['tm-ring-row', {
        'tm-ring-gap' : !schedule.covering(side),
        'tm-ring-hot' : held.focused === pass.number
      }],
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
    key   : held.picked.station,
    style : { '--tm-ring-inner': `${(schedule.SWATH.inner / schedule.SWATH.outer * 100).toFixed(2)}%` }
  }, [
    set('Covered by', held.picked.sides.filter(side => schedule.covering(side))),
    set('In the gap of', held.picked.sides.filter(side => !schedule.covering(side)))
  ])
}

/**
 * The column beside the map, the menu's chip over the passes near the picked
 * place, or over every place gathered by the passes that cover it while the
 * map shows the whole network.
 */
export const side = (siding: Siding): VNode => h('div', { class: 'tm-ring-side' }, [
  chipped(siding),
  siding.held ? sides(siding.held, siding.focus) : gathered(siding)
])
