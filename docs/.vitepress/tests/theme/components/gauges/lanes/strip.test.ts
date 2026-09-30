// @vitest-environment happy-dom
import { mount }                 from '@vue/test-utils'
import { describe, expect }      from 'vitest'
import { effectScope, nextTick } from 'vue'

import { Course }       from '../../../../../lib/shared/gauges/lanes/course.ts'
import { Reading }      from '../../../../../theme/components/gauges/lanes/reading.ts'
import { RouteStrip }   from '../../../../../theme/components/gauges/lanes/strip.ts'
import { frames, test } from '../../../../common/mounting.ts'

/**
 * The strip over a route whose course takes 100 at each box, laid and at rest
 * at the route's end, beside the reading it scrubs.
 */
function stripped() {
  const reading = effectScope().run(() => new Reading())!
  reading.laid(Course.even(reading.route.value, 100))
  const strip   = mount(RouteStrip, { attachTo: document.body, props: { reading } })
  const track   = strip.find('.tm-lanes-track')
  track.element.getBoundingClientRect = () => DOMRect.fromRect({ height: 34, width: 528, x: 0, y: 0 })
  return { reading, slider: strip.find('[role="slider"]'), strip, track }
}

describe('the strip over the route', () => {
  test('marks each step, a diamond in the answer’s color for a question and a tick for any other', () => {
    const { strip } = stripped()
    const ticks     = strip.findAll('.tm-lanes-tick')
    expect([ticks.length, ticks[1]!.classes(), ticks[2]!.classes(), ticks[4]!.classes()]).toStrictEqual([
      11,
      ['tm-lanes-tick', 'tm-lanes-diamond', 'tm-lanes-yes'],
      ['tm-lanes-tick', 'tm-lanes-diamond', 'tm-lanes-no'],
      ['tm-lanes-tick', 'tm-lanes-erddap']
    ])
  })

  test('counts the step the dot stands at, and names it for a screen reader', () => {
    const { slider, strip } = stripped()
    expect([strip.find('.tm-lanes-count').text(), slider.attributes('aria-valuetext')])
      .toStrictEqual(['Step 11 of 11', 'Step 11 of 11, Save what came back into the gauge’s files'])
  })

})

describe('playing and scrubbing the dot', () => {
  test('replays a route that has landed, pauses it playing, and plays on from where it paused', async () => {
    const { reading, strip } = stripped()
    const play               = strip.find('.tm-lanes-play')
    const said               = [play.text()]
    await play.trigger('click')
    said.push(play.text())
    await play.trigger('click')
    said.push(play.text())
    expect([said, reading.run.travelled.value]).toStrictEqual([['Replay', 'Pause', 'Play'], 0])
  })

  test('eases the dot a step back and forth with the arrow keys', async () => {
    const { reading, slider } = stripped()
    await slider.trigger('keydown', { key: 'ArrowLeft' })
    frames(1)
    await nextTick()
    const back = reading.run.step.value
    await slider.trigger('keydown', { key: 'Home' })
    frames(2)
    expect([back, reading.run.step.value]).toStrictEqual([9, 0])
  })

  test('moves the dot to a step the strip is pressed at, and follows a drag at once', async () => {
    const { reading, track } = stripped()
    await track.trigger('pointerdown', { button: 0, clientX: 264, pointerId: 1 })
    frames(2)
    const pressed = reading.run.step.value
    await track.trigger('pointermove', { clientX: 14, pointerId: 1 })
    await track.trigger('pointerup', { pointerId: 1 })
    expect([pressed, reading.run.step.value]).toStrictEqual([5, 0])
  })

  test('says nothing of a step past the route’s end', () => {
    const { slider } = stripped()
    expect(slider.attributes('aria-valuemax')).toBe('10')
  })
})
