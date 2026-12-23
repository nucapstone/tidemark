// @vitest-environment happy-dom
import { describe, expect, it, onTestFinished, vi } from 'vitest'

import {
  type Still,
  grain,
  rasterAhead
} from '../../../../../../docs/classroom/presentations/2.0/slides/residual-grain.ts'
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

/**
 * Stands in for the browser's idle stretches, image loads, and canvas, noting
 * the order of each stretch and each tile drawn.
 */
function drawingByHand(): { log: string[] } {
  const log: string[] = []
  vi.stubGlobal('requestIdleCallback', (done: () => void) => {
    log.push('idle')
    queueMicrotask(done)
  })
  vi.stubGlobal(
    'Image',
    class {
      addEventListener(_: string, done: () => void) {
        queueMicrotask(done)
      }
    }
  )
  const pen = {
    drawImage: (_: unknown, x: number, y: number) => log.push(`${x},${y}`),
    getImageData: () => null
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(new Blob()))
  return { log }
}

describe('the grain over slide 7', () => {
  it('is drawn whole ahead of the slide, one tile to each idle stretch', async () => {
    const { log } = drawingByHand()
    const still: Still = {}
    await rasterAhead(still)
    const corners = Array.from({ length: 180 }, (_, k) => `${(k % 20) * 125},${Math.floor(k / 20) * 125}`)
    expect(log).toStrictEqual(corners.flatMap(corner => ['idle', corner]))
  })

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
