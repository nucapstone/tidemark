import { PAUSED }               from '@tidemark/kit/motion'
import { describe, expect, it } from 'vitest'

import { THEMED }           from '../../common/drawing/drawn.ts'
import { Sheet }            from '../../common/sheet/sheet.ts'
import { WRITTEN, sheetAt } from '../../common/sheet/written.ts'

const KIT = sheetAt('legacy.css')
/**
 * The classes each of `rules` names, in order.
 */
const classesOf = (rules: Sheet['rules']): string[][] => rules.map(rule => rule.classes.toSorted())

const SHEETS = Sheet.read(WRITTEN.map(sheet => sheet.css).join('\n'))
/**
 * Every rule of the site's sheets and of the drawings' sheet the site serves.
 */
const RULES = [...SHEETS.rules, ...THEMED.rules]
/**
 * Each theme variable of the drawings' sheet naming an animation that runs
 * for good, which a mark's rule reads in place of the animation itself.
 */
const FOREVER = new Set(THEMED.rules.flatMap(rule => rule.declared)
  .filter(one => one.name.startsWith('--animate-') && one.loops).map(one => one.name))
/**
 * Every rule of those sheets that holds an animation under the attribute the
 * site's pause sets on the root.
 */
const HELD = RULES.filter(rule => rule.attributes.some(({ name }) => name === PAUSED)
  && rule.declared.some(one => one.name === 'animation-play-state'))
/**
 * Every rule of those sheets that runs an animation for good, itself or
 * through a theme variable.
 */
const LOOPING = RULES.filter(rule => rule.declared.some(one => one.loops && !FOREVER.has(one.name)
  || one.name === 'animation' && one.reads.some(read => FOREVER.has(read))))

describe('a tile of a key set out in tiles the keyboard’s focus stands on', () => {
  it('rings in the paint of its own marks, and only where the browser shows the focus', () => {
    expect([KIT.rules.flatMap(rule => rule.statesSetting('border', 'tm-key-tile')),
      KIT.declaredFor('tm-key-tile').border?.reads])
      .toStrictEqual([['focus-visible'], ['--tm-stroke-2', '--tm-key-hue']])
  })
})

describe('the site’s pause across the sheets', () => {
  it('holds every animation that loops for good under the attribute the pause sets on the root', () => {
    expect([classesOf(HELD), LOOPING.length > 0]).toStrictEqual([classesOf(LOOPING), true])
  })

  it('reads a loop wherever a sheet writes one, as a shorthand or an iteration count, past '
   + 'a custom property', () => {
    const read = Sheet.read('.a { animation-iteration-count: infinite } '
                          + '.b { animation: x 1s linear infinite } '
                          + '.c { animation: x var(--t) linear infinite } .d { animation: x 1s }')
    expect(read.rules.map(rule => rule.declared.some(one => one.loops)))
      .toStrictEqual([true, true, true, false])
  })
})

