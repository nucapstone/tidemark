// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { moving } from '../../../../common/presentations/gaps.ts'
import { test } from '../../../../common/presentations/stage.ts'

const COIN = 'rgb(1, 2, 3)'
const RIM = 'rgb(4, 5, 6)'

/**
 * The move from slide 5 into slide 6, drawn at any millisecond of its two
 * seconds, with the gauge's ring and the globe's rim in inks of their own.
 */
function turned() {
  const { incoming, outgoing, paint, veil } = moving(5)
  const coin = [...outgoing.querySelectorAll<SVGElement>('circle.tk-gauge-target')].at(-1)!
  coin.style.stroke = COIN
  incoming.querySelector<SVGElement>('.tk-dt-disc')!.style.stroke = RIM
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

    expect(opening[0]).toContain(`${RIM} 0.0%, ${COIN}`)
    expect(ring().style.stroke).toContain(`${RIM} 100.0%, ${COIN}`)
    expect(ring().style.strokeWidth).toBe('1.5px')
  })

  test('holds the heading back until the globe has opened, then brings it in', () => {
    const { draw, heading } = turned()
    draw(1440)
    const held = heading()
    draw(1999)

    expect(held).toStrictEqual(['0', '0'])
    expect(heading()).toStrictEqual(['', ''])
  })
})
