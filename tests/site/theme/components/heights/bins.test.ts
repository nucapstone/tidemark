// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'

import * as pass                     from '../../../../../docs/.vitepress/lib/shared/heights/pass.ts'
import { median }                    from '../../../../../docs/.vitepress/lib/shared/heights/statistics.ts'
import { LABEL, ticked, ticksOf }    from '../../../../../docs/.vitepress/theme/components/heights/bins.tsx'
import { type Frame, binAt, framed } from '../../../../../docs/.vitepress/theme/components/heights/frame.ts'
import { PassHeights }               from '../../../../../docs/.vitepress/theme/components/heights/heights.tsx'
import { reachOf }                   from '../../../../../docs/.vitepress/theme/components/heights/reading.ts'
import { overfineOn, test }          from '../../../common/harness/mounting.ts'

/**
 * Where each tick's label spans along the bins of `frame`, the label at
 * either end of the reach `reach` set flush with that end and every other one
 * centered on its tick.
 */
const spansOf = (frame: Frame, reach: number): (readonly [number, number])[] => ticksOf(frame).map(cm => {
  const wide = ticked(cm, reach).length * LABEL.glyph
  const end  = Math.abs(cm) === reach
  const at   = end ? cm < 0 ? frame.left : frame.right - wide : binAt(frame, cm) - wide / 2
  return [at, at + wide] as const
})

describe('the ticks under the bins', () => {
  test.for([320, 390, 768, 1280, 1920].flatMap(width => [30, 75, 150, 500].map(reach => ({ reach, width }))))(
    'names no two ticks closer than the gap between labels, $width pixels across a reach of $reach centimeters',
    ({ reach, width }) => {
      const spans = spansOf(framed(width, 1, { reach, size: 1 }), reach)
      expect(spans.slice(1).map(([from], place) => from - spans[place]![1] >= LABEL.gap)).not.toContain(false)
    }
  )
})

describe('the bins', () => {
  test('stacks each usable sample within reach of the height, and draws one row for the spread and each uncertainty', () => {
    const widget = mount(PassHeights)
    const usable = pass.selected(pass.DEFAULTS).usable
    const height = median(usable.map(sample => sample.height))
    const { reach, size } = reachOf(pass.OPENING)
    const within = usable.filter(sample => Math.abs(Math.round((sample.height - height) / (0.01 * size))) <= reach / size)
    expect(within.length).toBeLessThanOrEqual(usable.length)
    expect(widget.findAll('circle.pass-bead:not([data-state])')).toHaveLength(within.length)
    expect(widget.findAll('[data-interval]')).toHaveLength(4)
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(mount(PassHeights))).toStrictEqual([])
  })
})
