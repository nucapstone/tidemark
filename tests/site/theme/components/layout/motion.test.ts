// @vitest-environment happy-dom
import { MOTION_KEY }                              from '@tidemark/kit/motion'
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import navBar                                      from 'vitepress/dist/client/theme-default/components/VPNavBar.vue?raw'
import vpSwitch                                    from 'vitepress/dist/client/theme-default/components/VPSwitch.vue?raw'
import { describe, expect }                        from 'vitest'
import { h, nextTick }                             from 'vue'
import { renderToString }                          from 'vue/server-renderer'

import { MotionSwitch }          from '../../../../../docs/.vitepress/theme/components/layout/motion.tsx'
import { asking, holding, test } from '../../../common/harness/mounting.ts'
import { Sheet }                 from '../../../common/sheet/sheet.ts'

/**
 * The rules a component of the default theme sets in the styles it scopes.
 */
const scoped = (component: string): Sheet =>
  Sheet.read(/<style scoped>(?<css>[\s\S]*)<\/style>/u.exec(component)!.groups!.css!)

const BAR    = scoped(navBar)
const SWITCH = scoped(vpSwitch)

/**
 * The length a part of the switch takes from the utility `utility` among its
 * classes, the step it names read as pixels, as in `w-40` for `40px`.
 */
const measured = (part: Pick<DOMWrapper<Element>, 'classes'>, utility: string): string | undefined =>
  part.classes().find(name => name.startsWith(`${utility}-`))?.replace(`${utility}-`, '').concat('px')

/**
 * A length the default theme writes in rems, as the pixels it takes at the
 * root's own size.
 */
const pixels = (length: string | undefined): string | undefined =>
  length?.endsWith('rem') ? `${Math.round(Number(length.slice(0, -3)) * 16)}px` : length

/**
 * What a reader meets on the switch, as its state, its name, its hint, and
 * the glyph its thumb shows, the swell or the level line, whichever its class
 * leaves unfaded at that state.
 */
const read = (switched: VueWrapper): string[] => {
  const root           = switched.get('[data-switch-root]')
  const state          = root.attributes('data-state')!
  const fade           = state === 'checked' ? 'in-on:opacity-0' : 'not-in-on:opacity-0'
  const [swell, level] = switched.findAll('[data-switch-thumb] path')
  const shown          = Object.entries({ level, swell }).find(([, path]) => path && !path.classes(fade))?.[0]
  return [state, switched.get('[role=switch]').attributes('aria-label')!, root.attributes('title')!, shown ?? 'nothing']
}

describe('the switch that holds and plays the drawings', () => {
  test('stands on, named for the drawings it turns, while they play', () => {
    expect(read(mount(MotionSwitch)))
      .toStrictEqual(['checked', 'Moving drawings', 'Pause the moving drawings', 'swell'])
  })

  test('holds the drawings on a press and keeps the reader’s choice, and plays them '
     + 'again on the next', async () => {
    const switched = mount(MotionSwitch)
    await switched.get('[role=switch]').trigger('click')
    expect([...read(switched), localStorage.getItem(MOTION_KEY)])
      .toStrictEqual(['unchecked', 'Moving drawings', 'Play the moving drawings', 'level', 'paused'])
    await switched.get('[role=switch]').trigger('click')
    expect(read(switched)[0]).toBe('checked')
  })

  test('stands off for a reader who prefers reduced motion, whose drawings hold '
     + 'until they press it', async () => {
    await asking('reduce')
    const switched = mount(MotionSwitch)
    await nextTick()
    expect(read(switched)[0]).toBe('unchecked')
  })

  test('renders on for the server whatever the reader chose, so the page hydrates as it was '
     + 'rendered', async () => {
    await holding()
    expect(await renderToString(h(MotionSwitch))).toMatch(/data-switch-root="[^"]+" data-state="checked"/u)
  })
})

describe('the switch in the bar beside the scheme switch', () => {
  test('stands as far from what comes before it as the default theme keeps on either side of the scheme switch', () => {
    const kept = [BAR.declaredFor('menu', 'appearance')['margin-inline-end'],
      BAR.declaredFor('appearance', 'social-links')['margin-inline-start']].map(one => pixels(one?.values[0]))
    const seat = mount(MotionSwitch).find('div')
    expect([measured(seat, 'pl'), measured(seat, 'pl')]).toStrictEqual(kept)
  })

  test('sets its track and its thumb at the default theme’s own switch’s measures', () => {
    const switched         = mount(MotionSwitch)
    const [control, thumb] = ['[data-switch-control]', '[data-switch-thumb]'].map(part => switched.get(part))
    const [track, check]   = [SWITCH.declaredFor('VPSwitch'), SWITCH.declaredFor('check')]
    expect([control, control, control, thumb, thumb, thumb, thumb].map((part, at) => measured(part!, ['w', 'h', 'rounded', 'top', 'left', 'size', 'size'][at]!)))
      .toStrictEqual([track.width, track.height, track['border-radius'], check.top, check['inset-inline-start'], check.width, check.height]
        .map(one => pixels(one?.values[0])))
  })

  test('rounds its thumb whole, as the scheme switch rounds its own', () => {
    expect([/\.check \{[^}]*border-radius: (?<radius>[^;]+);/u.exec(vpSwitch)?.groups?.radius, mount(MotionSwitch).get('[data-switch-thumb]').classes('rounded-pill')])
      .toStrictEqual(['50%', true])
  })

  test('moves the thumb along the track as far as its thumb is wide, as the scheme switch moves its own', () => {
    const thumb = mount(MotionSwitch).get('[data-switch-thumb]')
    expect(measured(thumb, 'on:translate-x')).toBe(measured(thumb, 'size'))
  })
})
