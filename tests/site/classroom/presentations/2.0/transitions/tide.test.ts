// @vitest-environment happy-dom
import { expect } from 'vitest'

import { interrupted, moving } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

test('builds the staff off the page, so no join of slide 9’s veil falls between its style reads', () => {
  expect(interrupted(9)).toStrictEqual([0, true])
})

test('runs the veil’s swell and slide 10’s together while the change goes on', () => {
  const { incoming, paint, veil } = moving(9)
  paint(2000 / 2400)
  const swell = incoming.querySelector('.tk-cb-pen')!.parentElement!
  const line = veil.querySelector('g[mask] > path:last-child')!.getAttribute('d')!
  // What is left of each height once a swell 7.0 units east of its start is taken off.
  const rest = Array.from(line.matchAll(/[ML]([\d.]+) ([\d.]+)/gu), ([, x, y]) => {
    return Number(y) - 4 * Math.sin(((Number(x) - 7.02) * Math.PI) / 40)
  })
  expect(swell.getAttribute('transform')).toBe('translate(7.0 0)')
  expect(Math.max(...rest) - Math.min(...rest)).toBeLessThan(0.5)
})
