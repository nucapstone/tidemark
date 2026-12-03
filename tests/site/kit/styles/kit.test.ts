import { OPEN }                 from '@tidemark/kit/chrome'
import { PAUSED }               from '@tidemark/kit/motion'
import { describe, expect, it } from 'vitest'

import * as paint                             from '../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { COMMITTED, THEMED }                  from '../../common/drawing/drawn.ts'
import { stylesIn }                           from '../../common/harness/markup.ts'
import { Sheet }                              from '../../common/sheet/sheet.ts'
import { SHEETS, WRITTEN, foldedIn, sheetAt } from '../../common/sheet/written.ts'

const KIT = sheetAt('legacy.css')
/**
 * The classes each of `rules` names, in order.
 */
const classesOf = (rules: Sheet['rules']): string[][] => rules.map(rule => rule.classes.toSorted())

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

// VitePress's own steps, at which its default theme rearranges the page, written in rem as it writes them.
const WIDTHS  = new Set(['40rem', '48rem', '60rem', '80rem'])

/**
 * Whether a class belongs to the drawings' own namespace.
 */
const drawn = (name: string): boolean => name === 'tr' || name.startsWith('tr-')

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
})

describe('the stylesheets the theme serves', () => {
  it('sizes a drawing under the same class the renderer marks it with', () => {
    expect(SHEETS.classes).toContain(paint.PLATE_MARK)
    expect(SHEETS.declaredFor(paint.PLATE_MARK).width?.percent).toBe(100)
  })

  // The build rewrites every asset to a hashed `/assets/` address, so a drawing is reached by its class.
  it('keys no rule on an address the build rewrites', () => {
    const keyed = SHEETS.attributes
    expect(keyed.map(one => one.name)).not.toContain('src')
    expect(keyed.map(one => one.name)).not.toContain('href')
    expect(keyed.map(one => one.value).join(' ')).not.toMatch(/figures\/|\/assets\//u)
  })
})

describe('the widths the sheets switch at', () => {
  it('switches only where VitePress itself rearranges the page, in the unit it writes', () => {
    expect(SHEETS.widths.filter(width => !WIDTHS.has(width))).toStrictEqual([])
  })
})

describe('the motion the sheets set', () => {
  it('takes every duration from the timing record, so reduced motion reaches each one', () => {
    expect(SHEETS.times).toStrictEqual([])
  })
})

describe('the moves the sheets set', () => {
  // The build reads every sheet through lightningcss, which keeps only the transform of such a rule,
  // so a key's name centered by the translate stands half a row below its mark once built.
  it('moves nothing through both a translate and a transform in one rule', () => {
    expect(WRITTEN.flatMap(sheet => foldedIn(sheet.css).map(rule => `${sheet.name}: ${rule}`))).toStrictEqual([])
  })
})

describe('the drawings’ sheet beside the site’s', () => {
  it('paints no drawing on the page by the reader’s scheme, only by the dark class the site sets', () => {
    expect([...SHEETS.schemed, ...THEMED.schemed].filter(drawn)).toStrictEqual([])
  })

  it('leaves the committed file, which no page sheet reaches, to follow the reader’s scheme', () => {
    const [own] = stylesIn(COMMITTED.measurement_sum!.file)
    expect([...Sheet.read(own!).schemed].filter(drawn)).not.toStrictEqual([])
  })

  it('grows a gauge under the very mark the map puts on the one whose card is open', () => {
    expect(THEMED.attributes.filter(one => one.name === OPEN)).not.toStrictEqual([])
  })
})

describe('the stylesheet a committed drawing carries', () => {
  it('gives the committed file its own rules and the embedded drawing none', () => {
    const { drawing, file } = COMMITTED.measurement_sum!
    expect(stylesIn(file)).toHaveLength(1)
    expect(stylesIn(paint.embedded(drawing, 'a stretch of water'))).toStrictEqual([])
  })
})

describe('the lengths a committed drawing carries', () => {
  it.each(Object.entries(COMMITTED))('draws %s from the declared lengths it carries alone', (_, { file }) => {
    expect(stylesIn(file).flatMap(css => Sheet.read(css).literals)).toStrictEqual([])
  })
})
