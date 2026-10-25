// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { h, nextTick }            from 'vue'
import { renderToString }         from 'vue/server-renderer'

import { MotionSwitch }          from '../../../../theme/components/layout/motion.ts'
import { MOTION_KEY }            from '../../../../theme/controls/motion.ts'
import { asking, holding, test } from '../../../common/harness/mounting.ts'

/**
 * What a reader meets on the switch, as its state, its name, its hint, and
 * the glyph its thumb shows.
 */
const read = (switched: VueWrapper): string[] => {
  const button = switched.get('button')
  const shown  = button.attributes('aria-checked') === 'true' ? 'tm-motion-swell' : 'tm-motion-level'
  return [button.attributes('aria-checked')!, button.attributes('aria-label')!, button.attributes('title')!,
    switched.find(`.tm-switch-thumb .${shown}`).exists() ? shown : 'nothing']
}

describe('the switch that holds and plays the drawings', () => {
  test('stands on, named for the drawings it turns, while they play', () => {
    expect(read(mount(MotionSwitch)))
      .toStrictEqual(['true', 'Moving drawings', 'Pause the moving drawings', 'tm-motion-swell'])
  })

  test('holds the drawings on a press and keeps the reader’s choice, and plays them '
     + 'again on the next', async () => {
    const switched = mount(MotionSwitch)
    await switched.get('button').trigger('click')
    expect([...read(switched), localStorage.getItem(MOTION_KEY)])
      .toStrictEqual(['false', 'Moving drawings', 'Play the moving drawings', 'tm-motion-level', 'paused'])
    await switched.get('button').trigger('click')
    expect(read(switched)[0]).toBe('true')
  })

  test('stands off for a reader who prefers reduced motion, whose drawings hold '
     + 'until they press it', async () => {
    await asking('reduce')
    const switched = mount(MotionSwitch)
    await nextTick()
    expect(read(switched)[0]).toBe('false')
  })

  test('renders on for the server whatever the reader chose, so the page hydrates as it was '
     + 'rendered', async () => {
    await holding()
    expect(await renderToString(h(MotionSwitch))).toContain('aria-checked="true"')
  })
})
