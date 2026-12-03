// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import { PassAcross }    from '../../../../../docs/.vitepress/theme/components/findings/crossing.tsx'
import { alongTime, at } from '../../../../../docs/.vitepress/theme/components/findings/figure.tsx'
import { GaugeGrouped }  from '../../../../../docs/.vitepress/theme/components/findings/gauge.tsx'
import { reachOf }       from '../../../../../docs/.vitepress/theme/components/findings/marks.tsx'
import { PassTelescope } from '../../../../../docs/.vitepress/theme/components/findings/pass.tsx'
import { test }          from '../../../common/findings/page.ts'
import { resizing }      from '../../../common/harness/mounting.ts'

describe('where the findings figures place a mark', () => {
  test.each([
    { first: 0,   last: 100, placed: [0, 25, 100], times: [0, 25, 100] },
    { first: 40,  last: 40,  placed: [50],         times: [40]         }
  ])('places instants from $first to $last ms across 0 to 100 px', ({ first, last, placed, times }) => {
    expect(times.map(alongTime(first, last, 0, 100))).toStrictEqual(placed)
  })

  test.each([
    { scale: 1, transform: 'translate(1.50px, 2.00px)'              },
    { scale: 2, transform: 'translate(1.50px, 2.00px) scale(2.000)' }
  ])('writes the transform of a mark at scale $scale', ({ scale, transform }) => {
    expect(at(1.5, 2, scale)).toBe(transform)
  })

  test.each([
    { least: 10, reach: 10, values: []           },
    { least: 10, reach: 25, values: [-21, 4, 22] }
  ])('spans $reach cm either side for residuals $values', ({ least, reach, values }) => {
    expect(reachOf(values, least)).toBe(reach)
  })
})

describe('the offsets page’s figures in a phone’s column', () => {
  test.each([
    ['one gauge pass by pass', GaugeGrouped],
    ['one pass across the gauges', PassAcross],
    ['one pass at its gauge', PassTelescope]
  ] as const)('sets %s with its readout flush with the column’s start', async (_name, figure) => {
    const resize = resizing()
    const widget = mount(figure, { attachTo: document.body })
    await resize(342)
    expect(widget.find('[data-visual] > .grid > .text-start').exists()).toBe(true)
    widget.unmount()
  })
})
