import { describe, expect, it } from 'vitest'

import type { StyleRule }    from '../../../common/sheet/style.ts'
import { WRITTEN, sheetAt } from '../../../common/sheet/written.ts'

const BUTTON = sheetAt('surfaces.css')
const LINKS  = sheetAt('layout/links.css')
const PAGE   = sheetAt('layout/page.css')
/**
 * Every longhand that draws the water, its crests, and the tint ahead of it.
 */
const LAYERS = ['background-image', 'background-position', 'background-repeat', 'background-size']

/**
 * Every rule of `rules` that raises the water.
 */
const raising = (rules: readonly StyleRule[]): StyleRule[] =>
  rules.filter(rule => rule.declared.some(one => one.name === '--tm-water'))

/**
 * What the rule of `rules` raising the water in `state` reads for `property`.
 */
const readIn = (rules: readonly StyleRule[], state: string, property: string): string[] | undefined =>
  raising(rules).find(rule => rule.states.includes(state))?.declared.find(one => one.name === property)?.reads

/**
 * The waits among the values `reads` names, each pause and each lag.
 */
const waits = (reads: readonly string[] = []): string[] =>
  reads.filter(name => name.startsWith('--tm-pause-') || name === '--tm-time-lag')

describe.each([
  { at: ['a'], delays: ['--tm-pause-link', '--tm-pause-link', '--tm-time-lag'], named: 'a link', sheet: LINKS },
  {
    at     : ['tm-button'],
    delays : ['--tm-pause-link', '--tm-pause-link', '--tm-pause-link', '--tm-time-lag'],
    named  : 'a button',
    sheet  : BUTTON
  }
])('the water $named fills with', ({ at, delays, sheet }) => {
  it('rises under the pointer only on a device whose pointer hovers, so a tap leaves none behind', () => {
    const hovering = sheet.media.filter(media => media.queries.flat().includes('hover: hover')).flatMap(media => media.rules)
    expect([raising(sheet.unqueried.rules).flatMap(rule => rule.states).includes('hover'),
      raising(hovering).flatMap(rule => rule.states).includes('hover')]).toStrictEqual([false, true])
  })

  it('waits the link’s pause under a resting pointer before it rises, the words turning a beat later', () => {
    expect(waits(readIn(sheet.rules, 'hover', 'transition'))).toStrictEqual(delays)
  })

  it('rises at once on the keyboard’s focus, wherever the device', () => {
    expect([raising(sheet.unqueried.rules).flatMap(rule => rule.states).includes('focus-visible'),
      readIn(sheet.rules, 'focus-visible', 'transition'), waits(sheet.unqueried.declaredFor(...at).transition?.reads)])
      .toStrictEqual([true, undefined, []])
  })

  it.each(['hover', 'focus-visible'])('turns the words to the page’s ground under %s', (state) => {
    expect(readIn(sheet.rules, state, 'color')).toStrictEqual(['--tm-page'])
  })

  it('rises and drains over the declared rise on the site’s glide', () => {
    expect(sheet.unqueried.declaredFor(...at).transition?.reads.slice(0, 2)).toStrictEqual(['--tm-time-rise', '--tm-glide'])
  })
})

describe('the water a link fills with', () => {
  it.each(LAYERS)('draws its %s as a button’s does, so both fill with one water', (layer) => {
    const [link, button] = [LINKS.declaredFor('a'), BUTTON.declaredFor('tm-button')].map(set => set[layer])
    expect([link?.values, link?.reads]).toStrictEqual([button?.values, button?.reads])
  })

  it('rises in the link’s color wherever a part names none of its own, and a citation in its own hue', () => {
    const root = BUTTON.rules.find(rule => rule.states.includes('root'))
    expect([root?.declared.find(one => one.name === '--tm-water-ink')?.reads,
      PAGE.declaredFor('footnote-ref', 'a')['--tm-water-ink']?.reads]).toStrictEqual([['--tm-link'], ['--tm-cite']])
  })

  it('stands a hair past the words on either side, which its margin takes back, so no word moves', () => {
    const written = WRITTEN.find(sheet => sheet.name === 'layout/links.css')!.css
    const padding = /padding-inline\s*:\s*([^;]+);/u.exec(written)?.[1]
    expect(/margin-inline\s*:\s*([^;]+);/u.exec(written)?.[1]).toBe(`calc(-1 * ${padding})`)
  })
})
