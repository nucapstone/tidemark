// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick, ref } from 'vue'

import { Meter }        from '../../../theme/controls/meter.ts'
import { asking, test } from '../../common/harness/mounting.ts'

/**
 * A meter reading `ratio`, which a test changes to see it glide.
 */
function metered(from: number) {
  const ratio = ref(from)
  const meter = mount({ render: () => h(Meter, { label: 'On light', ratio: ratio.value }) })
  return { meter: meter.find('[role=meter]'), ratio, shown: () => meter.find('.tm-meter-ratio').text() }
}

describe('a meter', () => {
  test('reads its ratio, its bounds, and its label as a screen reader reads them', () => {
    const { meter } = metered(4.5234)
    const label     = meter.find(`#${meter.attributes('aria-labelledby')!}`)
    expect(['aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext']
      .map(name => meter.attributes(name))).toStrictEqual(['1', '21', '4.5234', '4.52:1'])
    expect(label.text()).toBe('On light')
  })

  test.each([
    { ratio: 1,   reaches: 'none', width: '0.00%'   },
    { ratio: 2.9, reaches: 'none', width: '34.97%'  },
    { ratio: 3,   reaches: 'mark', width: '36.08%'  },
    { ratio: 4.5, reaches: 'text', width: '49.40%'  },
    { ratio: 21,  reaches: 'text', width: '100.00%' }
  ])('fills $width of its track at $ratio:1, which reaches $reaches', ({ ratio, reaches, width }) => {
    const { meter } = metered(ratio)
    expect([meter.attributes('data-reaches'), meter.find('.tm-meter-fill').attributes('style')])
      .toStrictEqual([reaches, `width: ${width};`])
  })

  test('marks where WCAG’s asks of a mark and of text fall, beside each ratio', () => {
    const { meter } = metered(2)
    expect(meter.findAll('.tm-meter-tick').map(tick => tick.attributes('style')))
      .toStrictEqual(['left: 36.08%;', 'left: 49.40%;'])
    expect(meter.findAll('.tm-meter-scale span').map(label => label.text())).toStrictEqual(['3', '4.5'])
  })

})

describe('the figure a meter writes', () => {
  test.each([
    { ratio: 4.496,  written: '4.49:1' },
    { ratio: 4.4999, written: '4.49:1' },
    { ratio: 2.996,  written: '2.99:1' },
    { ratio: 4.53,   written: '4.53:1' }
  ])('writes $ratio as $written, never rounding up to a threshold it misses', ({ ratio, written }) => {
    const { meter, shown } = metered(ratio)
    expect([shown(), meter.attributes('aria-valuetext')]).toStrictEqual([written, written])
  })

  test('counts toward a changed ratio for a reader who welcomes motion', async () => {
    const { ratio, shown } = metered(2)
    ratio.value = 7
    await nextTick()
    expect(shown()).toBe('2.00:1')
  })

  test('lands on a changed ratio at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const { ratio, shown } = metered(2)
    ratio.value = 7
    await nextTick()
    expect(shown()).toBe('7.00:1')
  })
})
