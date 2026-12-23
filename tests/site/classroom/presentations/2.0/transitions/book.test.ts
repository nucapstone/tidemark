// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { moving } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

const COIN = 'rgb(1, 2, 3)'

/**
 * The move from slide 5 into slide 6, drawn at any millisecond of its two
 * seconds, with the gauge's ring in an ink and weight of its own.
 */
function turned() {
  const { incoming, outgoing, paint, veil } = moving(5)
  const coin = [...outgoing.querySelectorAll<SVGElement>('circle.tk-gauge-target')].at(-1)!
  coin.style.stroke = COIN
  coin.style.strokeWidth = '2.4px'
  const heading = [
    incoming.querySelector('.tk-title')!.parentElement!,
    incoming.querySelector<SVGElement>('text.tk-halo.tk-end')!
  ]
  return {
    draw: (ms: number): void => paint(ms / 2000),
    heading: (): string[] => heading.map(part => `${part.style.visibility} ${part.style.opacity}`.trim()),
    ring: () => veil.querySelector('ellipse')!
  }
}

describe('the gauge’s ring turning into slide 6’s globe', () => {
  test('takes the rim’s ink and weight as it reaches the globe', () => {
    const { draw, ring } = turned()
    draw(80)
    const opening = [ring().style.stroke, ring().style.strokeWidth]
    draw(1440)

    expect(opening[0]).toContain(`var(--tm-ink) 0.0%, ${COIN}`)
    expect(ring().style.stroke).toContain(`var(--tm-ink) 100.0%, ${COIN}`)
    expect(ring().style.strokeWidth).toMatch(/^1(\.0+)?px$/u)
  })

  test.for([
    { drawn: 0, name: 'opens at full strength', opacity: 1 },
    { drawn: 80, name: 'rests between the mallets', opacity: 0.75 },
    { drawn: 819, name: 'comes to full a lead ahead of the second mallet', opacity: 1 }
  ])('$name', ({ drawn, opacity }) => {
    const { draw, ring } = turned()
    draw(drawn)

    expect(Number(ring().style.opacity)).toBeCloseTo(opacity, 2)
  })

  test('holds the heading back until the globe has opened, then brings it in', () => {
    const { draw, heading } = turned()
    draw(1497)
    const held = heading()
    draw(2000)

    expect(held).toStrictEqual(['0', '0'])
    expect(heading()).toStrictEqual(['', ''])
  })
})
