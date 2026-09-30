// @vitest-environment happy-dom
import { mount }                    from '@vue/test-utils'
import { describe, expect }         from 'vitest'
import { effectScope, h, nextTick } from 'vue'
import { renderToString }           from 'vue/server-renderer'

import { Reading }                 from '../../../../../theme/components/gauges/lanes/reading.ts'
import { LanesTrace }              from '../../../../../theme/components/gauges/lanes/trace.ts'
import { frames, measuring, test } from '../../../../common/mounting.ts'

/**
 * The route traced on a plate of its own, beside the reading it traces.
 */
function traced() {
  const reading = effectScope().run(() => new Reading())!
  const plate   = mount({ render: () => h('svg', [h(LanesTrace, { reading })]) }, { attachTo: document.body })
  return { plate, reading }
}

describe('the route traced before any script runs', () => {
  test('draws every part whole', async () => {
    const reading = effectScope().run(() => new Reading())!
    const page    = await renderToString(h('svg', [h(LanesTrace, { reading })]))
    expect([page.includes('data-part'), page.includes('stroke-dash')]).toStrictEqual([true, false])
  })
})

describe('the route traced once its parts are measured', () => {
  test('draws each link and each box’s round the route takes', () => {
    measuring()
    const { plate, reading } = traced()
    const route              = reading.route.value
    expect([plate.findAll('.tm-lanes-lit').length, plate.findAll('.tm-lanes-round').length])
      .toStrictEqual([route.links.length, route.seats.length])
  })

  test('colors each link an answer sends the fetch down from its own gradient', () => {
    measuring()
    const { plate } = traced()
    const lit       = plate.find('[data-part="saved>refresh"]')
    expect([lit.attributes('style'), plate.find('#tm-lanes-lead-saved-refresh').exists()])
      .toStrictEqual([expect.stringContaining('url(#tm-lanes-lead-saved-refresh)'), true])
  })

})

describe('the dot tracing the route', () => {
  test('rests with the whole route drawn and the dot hidden until the lanes are seen', async () => {
    measuring()
    const { plate } = traced()
    await nextTick()
    expect([plate.find('[data-part="look"]').attributes('style'), plate.find('.tm-lanes-dot').classes()])
      .toStrictEqual([expect.stringContaining('stroke-dashoffset: 0'), ['tm-lanes-dot', 'tm-lanes-plain']])
  })

  test('runs the dot down the route once seen, drawing in what it has passed', async () => {
    measuring()
    const { plate, reading } = traced()
    reading.see()
    frames(0.4)
    await nextTick()
    const dot = plate.find('.tm-lanes-dot')
    expect([dot.classes(), dot.attributes('transform'), reading.run.playing.value]).toStrictEqual([
      expect.arrayContaining(['tm-lanes-moving']),
      expect.stringMatching(/^translate\(/u),
      true
    ])
  })

  test('measures the route again once an answer is taken, and plays it from that question', async () => {
    measuring()
    const { plate, reading } = traced()
    reading.see()
    frames(8)
    reading.take('differs')
    await nextTick()
    await nextTick()
    expect([plate.findAll('.tm-lanes-round').length, reading.run.travelled.value > 0])
      .toStrictEqual([8, true])
  })

})

describe('the dot’s tone and the held mark on the trace', () => {
  test('tones the dot by the answer that led into the part it runs', async () => {
    measuring(40)
    const { plate, reading } = traced()
    reading.run.travelled.value = reading.run.course.value.reaches('refresh') - 1
    await nextTick()
    expect(plate.find('.tm-lanes-dot').classes()).toContain('tm-lanes-yes')
  })

  test('dims every part a held mark leaves out', async () => {
    measuring()
    const { plate, reading } = traced()
    reading.hold({ seat: 'look' })
    await nextTick()
    expect([plate.find('[data-part="look"]').classes(), plate.find('[data-part="small"]').classes()])
      .toStrictEqual([expect.arrayContaining(['tm-lanes-in']), expect.not.arrayContaining(['tm-lanes-in'])])
  })
})
