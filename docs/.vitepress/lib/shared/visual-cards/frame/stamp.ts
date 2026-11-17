import * as paint                            from '../../drawing/paint.ts'
import * as svg                              from '@tidemark/kit/drawing'
import { PALETTE }                           from '../../identity/palette.ts'
import { mix }                               from '../../preview/elements.ts'
import { PREVIEW }                           from '../../preview/schemas.ts'
import { type Field, fedBy, markOf, worded } from '../../sandbox/fields.ts'
import { type Column, FOOT, ROOM }           from './column.ts'
import { NIGHT }                             from './ink.ts'
import { type Context, inked }               from './kit.ts'
import type { Shown }                        from './shown.ts'

/**
 * Sets the labels of `held` one after another from `start` at `size`, the room
 * `ROOM.set` names between each two.
 *
 * Returns:
 *   Where each label starts beside the width they take together.
 */
function settingOf(held: readonly Field[], start: number, size: number, context: Context): { at: [string, number][], width: number } {
  const at: [string, number][] = []
  let along = start
  for (const { label } of held) {
    at.push([label, along])
    along += context.letters.widthOf(label, 'numerals', size) + ROOM.set
  }
  return { at, width: along - start - ROOM.set }
}

/**
 * The stamp the site sets beneath every visual reading data, struck along the card's foot
 * under the column: the commit, the data file the visual reads led by the mark
 * of the source that file is read from, and the release the build's version
 * names, each word in small capitals over its values, hairlines between them,
 * and the benchmark disk the stamp strikes, all in the card's Apricot. The gap
 * beside each hairline narrows where its full width would take the stamp past
 * `ROOM.edge`.
 */
export function stamp(shown: Shown, column: Column, context: Context): string[] {
  const { letters: { caps, widthOf, words } } = context
  const fields = worded(shown.built, shown.visual)
  const fed    = fedBy(shown.visual)
  const value  = 13
  const word   = 11
  const disk   = 30
  const lead   = (each: Field['word']): number => each === 'Data' ? value * 0.9 : 0
  const across = fields.map(([each, held]) => Math.max(widthOf(each.toUpperCase(), 'numerals', word, 0.1),
    lead(each) + settingOf(held, 0, value, context).width))
  const filled = across.reduce((sum, one) => sum + one, 0) + ROOM.disk + disk
  const most   = (PREVIEW.width - ROOM.edge - column.middle) * 2
  const gap    = Math.min(ROOM.field, (most - filled) / (2 * (fields.length - 1)))
  const total  = filled + gap * 2 * (fields.length - 1)
  let x        = column.middle - total / 2
  const row    = fields.flatMap(([each, held], at) => {
    const start = x
    x += across[at]! + gap * 2
    return [
      at > 0 ? svg.el('path', {
        'd'              : svg.plumb(start - gap, FOOT - ROOM.word - 10, FOOT + 3),
        'stroke'         : PALETTE['toronto-pale'],
        'stroke-opacity' : 0.35
      }) : '',
      caps(each, [start, FOOT - ROOM.word], PALETTE['toronto-pale'], { size: word }),
      each === 'Data' && fed ? inked(context, [svg.circle([start + value * 0.32, FOOT - value * 0.33], value * 0.27,
        { 'class': paint.of(markOf(fed)), 'stroke-width': 1.6 })]) : '',
      settingOf(held, start + lead(each), value, context).at
        .map(([label, along]) => words(label, [along, FOOT], { face: 'numerals', fill: PALETTE.apricot, size: value })).join('')
    ]
  })
  const center: svg.Point = [x - gap * 2 + ROOM.disk + disk / 2, FOOT - 11]
  const k                 = disk / 32
  const at                = (u: number, v: number): svg.Point => [center[0] + (u - 16) * k, center[1] + (v - 16) * k]
  const arms              = [[16, 3.4, 16, 9.4], [16, 22.6, 16, 28.6], [3.4, 16, 9.4, 16], [22.6, 16, 28.6, 16]] as const
  return [
    ...row,
    svg.circle(center, 14.6 * k, { 'fill': mix(PALETTE.apricot, NIGHT, 0.2), 'stroke': PALETTE.apricot, 'stroke-width': 1.6 }),
    svg.circle(center, 9.2 * k, { 'fill': mix(PALETTE.apricot, NIGHT, 0.1), 'stroke': PALETTE.apricot, 'stroke-width': 1.25 }),
    svg.el('path', {
      'd'              : arms.map(([u0, v0, u1, v1]) => svg.trail([at(u0, v0), at(u1, v1)])).join(' '),
      'fill'           : 'none',
      'stroke'         : PALETTE.apricot,
      'stroke-linecap' : 'round',
      'stroke-width'   : 2
    }),
    svg.circle(center, 1.9 * k, { fill: PALETTE.apricot })
  ]
}
