import { PAUSED }               from '@tidemark/kit/motion'
import navBar                   from 'vitepress/dist/client/theme-default/components/VPNavBar.vue?raw'
import vpSwitch                 from 'vitepress/dist/client/theme-default/components/VPSwitch.vue?raw'
import appearance               from 'vitepress/dist/client/theme-default/components/VPSwitchAppearance.vue?raw'
import { describe, expect, it } from 'vitest'

import { Sheet }            from '../../../common/sheet/sheet.ts'
import { WRITTEN, sheetAt } from '../../../common/sheet/written.ts'

/**
 * Every measure the switch in the bar shares with the default theme's own
 * switch, as the part of each that sets it.
 */
const PAIRED = [
  { ours: '[data-switch-control]', property: 'width', theirs: 'VPSwitch' },
  { ours: '[data-switch-control]', property: 'height', theirs: 'VPSwitch' },
  { ours: '[data-switch-control]', property: 'border', theirs: 'VPSwitch' },
  { ours: '[data-switch-control]', property: 'border-radius', theirs: 'VPSwitch' },
  { ours: '[data-switch-thumb]', property: 'top', theirs: 'check' },
  { ours: '[data-switch-thumb]', property: 'width', theirs: 'check' },
  { ours: '[data-switch-thumb]', property: 'height', theirs: 'check' }
] as const

/**
 * The classes each of `rules` names, in order.
 */
const classesOf = (rules: Sheet['rules']): string[][] => rules.map(rule => rule.classes.toSorted())

/**
 * The rules a component of the default theme sets in the styles it scopes.
 */
const scoped = (component: string): Sheet =>
  Sheet.read(/<style scoped>(?<css>[\s\S]*)<\/style>/u.exec(component)!.groups!.css!)

const BAR    = scoped(navBar)
const OURS   = sheetAt('layout/motion.css')
const SCHEME = scoped(appearance)
const SHEETS = Sheet.read(WRITTEN.map(sheet => sheet.css).join('\n'))
const SWITCH = scoped(vpSwitch)
/**
 * Every rule of the theme's sheets that holds an animation under the
 * attribute the site's pause sets on the root.
 */
const HELD = SHEETS.rules.filter(rule => rule.attributes.some(({ name }) => name === PAUSED)
  && rule.declared.some(one => one.name === 'animation-play-state'))
/**
 * Every rule of the theme's sheets that runs an animation for good.
 */
const LOOPING = SHEETS.rules.filter(rule => rule.declared.some(one => one.loops))

describe('the switch in the bar beside the scheme switch', () => {
  it('stands as far from what comes before it as the default theme keeps on either side '
   + 'of the scheme switch', () => {
    const gap  = OURS.declaredFor('tm-motion')['padding-left']?.values
    const kept = [BAR.declaredFor('menu', 'appearance')['margin-inline-end'],
      BAR.declaredFor('appearance', 'social-links')['margin-inline-start']]
    expect([gap, gap]).toStrictEqual(kept.map(one => one?.values))
  })

  it.each(PAIRED)('sets the $ours’s $property as the default '
                + 'theme sets its switch’s', ({ ours, property, theirs }) => {
    const set = SWITCH.declaredFor(theirs)[property]!.values
    expect([OURS.declaredFor('tm-motion', ours)[property]?.values, set.length > 0]).toStrictEqual([set, true])
  })

  it('stands the thumb as far in from the track’s start as the default theme’s, which sets the side a line starts on', () => {
    expect(OURS.declaredFor('tm-motion', '[data-switch-thumb]').left?.values)
      .toStrictEqual(SWITCH.declaredFor('check')['inset-inline-start']!.values)
  })

  it('moves the thumb as far along the track as the scheme switch moves its own', () => {
    const [moved] = OURS.declaredFor('tm-motion', '[data-switch-thumb]').translate!.values
    expect([moved]).toStrictEqual(SCHEME.declaredFor('dark', 'VPSwitchAppearance').transform!.values)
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
