// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { moving } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

/** How long the change from slide 1 runs, in milliseconds. */
const DURATION = 3000

/**
 * The change out of slide 1, drawn at any millisecond of its run.
 */
function leaving() {
  const { incoming, outgoing, paint, veil } = moving(1)
  return {
    incoming,
    outgoing,

    at(ms: number): SVGCircleElement[] {
      paint(ms / DURATION)
      return [...veil.querySelectorAll<SVGCircleElement>('g[clip-path] > circle')]
    }
  }
}

describe('slide 1’s gauge rings leaving for the traces', () => {
  test.for([
    { landing: 408, rank: 0 },
    { landing: 933, rank: 9 },
    { landing: 1256, rank: 16 },
    { landing: 1273, rank: 17 },
    { landing: 1524, rank: 20 }
  ])('lands lab ring $rank on the trace head $landing ms in', ({ landing, rank }) => {
    const { at, incoming } = leaving()
    const off = (ms: number): number => {
      const ring = at(ms)[rank]!
      const head = incoming.querySelector('.tk-head-lab')!
      return Math.hypot(
        Number(ring.getAttribute('cx')) - Number(head.getAttribute('cx')),
        Number(ring.getAttribute('cy')) - Number(head.getAttribute('cy'))
      )
    }
    expect(off(landing - 80)).toBeGreaterThan(0.5)
    expect(off(landing)).toBeLessThan(0.1)
  })

  test('tints a ring’s rim to the rim of the head it lands on', () => {
    const { at, incoming } = leaving()
    incoming.querySelector<SVGElement>('.tk-head-lab')!.style.stroke = 'rgb(1, 2, 3)'
    expect(at(1500)[0]!.style.stroke).toContain('rgb(1, 2, 3) 100.0%')
  })

  test('draws an anchor’s ring over the lab rings', () => {
    const { at, incoming } = leaving()
    incoming.querySelector<SVGElement>('.tk-head-federal')!.style.fill = 'rgb(4, 5, 6)'
    expect(at(1800).at(-1)!.style.fill).toContain('rgb(4, 5, 6) 100.0%')
  })

  test.for([
    { ms: 884, shown: 0 },
    { ms: 1000, shown: 0.3 }
  ])('shows $shown of the next slide $ms ms in', ({ ms, shown }) => {
    const { at, incoming } = leaving()
    at(ms)
    expect(Number(incoming.style.opacity)).toBeCloseTo(shown, 2)
  })

  test('shows the slide it leaves at its own strength through the one coming over it', () => {
    const { at, incoming, outgoing } = leaving()
    at(1000)
    const through = Number(outgoing.style.opacity) * (1 - Number(incoming.style.opacity))
    expect(through).toBeCloseTo(0.054, 2)
  })
})
