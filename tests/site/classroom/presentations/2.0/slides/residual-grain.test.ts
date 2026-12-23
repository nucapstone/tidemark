// @vitest-environment happy-dom
import { describe, expect, it, onTestFinished } from 'vitest'

import { grain } from '../../../../../../docs/classroom/presentations/2.0/slides/residual-grain.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'

/**
 * The grain laid under an empty slide, with the painter that drifts it.
 */
async function laid(): Promise<{ host: HTMLElement; paint: (now: number) => void }> {
  const host = document.createElement('div')
  const still = { address: Promise.resolve('blob:specks') }
  const paints: ((now: number) => void)[] = []
  const scene = new Scene(host, {
    beats: ['Only'],
    cls: 'tk-empty',
    name: 'Empty',
    draw: sc => {
      paints.push(grain(sc, still))
    }
  })
  onTestFinished(() => {
    scene.dispose()
  })
  await still.address
  return { host, paint: paints[0]! }
}

describe('the grain over slide 7', () => {
  it('lies beneath the drawing', async () => {
    const { host } = await laid()
    expect([...host.children].map(part => part.getAttribute('class'))).toStrictEqual([
      'tk-grain',
      'tr tk-slide tk-empty'
    ])
  })

  it.each([
    [0, 'translateX(0.000%)'],
    [10.37, 'translateX(3.000%)'],
    [67.37, 'translateX(0.100%)']
  ])('drifts 6 units a second from the first word, at %s s', async (now, transform) => {
    const { host, paint } = await laid()
    paint(now)
    expect(host.querySelector<HTMLElement>('.tk-grain > div')!.style.transform).toBe(transform)
  })
})
