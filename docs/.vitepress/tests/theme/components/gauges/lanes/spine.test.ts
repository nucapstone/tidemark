// @vitest-environment happy-dom
import { mount }                 from '@vue/test-utils'
import { describe, expect }      from 'vitest'
import { effectScope, nextTick } from 'vue'

import { Course }     from '../../../../../lib/shared/gauges/lanes/course.ts'
import { Reading }    from '../../../../../theme/components/gauges/lanes/reading.ts'
import { RouteSpine } from '../../../../../theme/components/gauges/lanes/spine.ts'
import { test }       from '../../../../common/mounting.ts'

/**
 * The route listed alone, beside the reading it lists.
 */
function listed() {
  const reading = effectScope().run(() => new Reading())!
  const spine   = mount(RouteSpine, { props: { reading } })
  return { reading, spine, stop: (index: number) => spine.findAll('.tm-lanes-stop')[index]! }
}

describe('the route listed alone', () => {
  test('lists every step of the route under the name of its lane', () => {
    const { reading, spine, stop } = listed()
    const where                    = (index: number) => stop(index).find('.tm-lanes-where')
    const lanes                    = expect.arrayContaining(['tm-lanes-erddap'])
    expect([spine.findAll('.tm-lanes-stop').length, where(0).text(), where(4).classes()])
      .toStrictEqual([reading.route.value.stops.length, 'On disk', lanes])
  })

  test('sets a step’s code as code', () => {
    const { stop } = listed()
    expect(stop(2).find('code').text()).toBe('--refresh')
  })

  test('tones each step by the answer that led into it', () => {
    const { stop } = listed()
    expect([stop(0).classes(), stop(3).classes()]).toStrictEqual([
      expect.arrayContaining(['tm-lanes-plain']),
      expect.arrayContaining(['tm-lanes-no'])
    ])
  })

  test('fades every step ahead of the one the run has reached', async () => {
    const { reading, stop } = listed()
    reading.laid(Course.even(reading.route.value, 100))
    reading.run.seek(3, false)
    await nextTick()
    expect([stop(3).classes(), stop(4).classes()]).toStrictEqual([
      expect.arrayContaining(['tm-lanes-current']),
      expect.arrayContaining(['tm-lanes-ahead'])
    ])
  })
})

describe('a question’s answers in the list', () => {
  test('marks the answer taken and takes the other when pressed', async () => {
    const { reading, stop } = listed()
    const [yes, no]         = stop(6).findAll('button')
    const marked            = [yes!.attributes('aria-pressed'), yes!.attributes('disabled')]
    await no!.trigger('click')
    expect([marked, reading.route.value.seats.at(-1)]).toStrictEqual([['true', ''], 'keep'])
  })

  test('offers neither answer of a question no reader answers', async () => {
    const { reading, spine } = listed()
    reading.take('returned')
    await nextTick()
    const earlier = spine.findAll('.tm-lanes-stop').find(item => item.text().includes('an earlier fetch'))!
    expect(earlier.findAll('button').map(button => button.attributes('disabled'))).toStrictEqual(['', ''])
  })
})
