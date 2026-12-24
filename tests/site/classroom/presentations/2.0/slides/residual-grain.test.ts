// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, onTestFinished, vi } from 'vitest'

import {
  type Still,
  grain,
  rasterAhead,
  washAhead,
  washAt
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
function drawingByHand(): { log: string[]; tiles: string[] } {
  const log: string[] = []
  const tiles: string[] = []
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

      #address = ''

      get src() {
        return this.#address
      }

      set src(address: string) {
        this.#address = address
        tiles.push(decodeURIComponent(address.slice(address.indexOf(',') + 1)))
      }
    }
  )
  const pen = {
    drawImage: (_: unknown, x: number, y: number) => log.push(`${x},${y}`),
    getImageData: () => null
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(new Blob()))
  return { log, tiles }
}

/**
 * A layer of the stage `width` by `height` pixels across the screen.
 */
function layerOf(width: number, height: number): HTMLElement {
  return Object.defineProperties(document.createElement('div'), {
    clientHeight: { value: height },
    clientWidth: { value: width }
  })
}

describe('the grain over slide 7', () => {
  it('is drawn whole ahead of the slide, one tile to each idle stretch', async () => {
    const { log } = drawingByHand()
    const still: Still = {}
    await rasterAhead(still)
    const corners = Array.from({ length: 180 }, (_, k) => `${(k % 20) * 125},${Math.floor(k / 20) * 125}`)
    expect(log).toStrictEqual(corners.flatMap(corner => ['idle', corner]))
  })
})

describe('each tile of the grain over slide 7', () => {
  it('filters no more than the tile shows', async () => {
    const { tiles } = drawingByHand()
    await rasterAhead({})
    const spans = tiles.map(svg => ({
      covered: Array.from(svg.matchAll(/ x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/gu), span =>
        span.slice(1).join(' ')
      ),
      viewed: /viewBox="([^"]+)"/u.exec(svg)![1]
    }))
    expect(spans).toHaveLength(180)
    for (const { covered, viewed } of spans) expect(covered).toStrictEqual([viewed, viewed])
  })
})

describe('the take’s grain, once for each layer', () => {
  it('rasters the take’s grain once, at the pixels its layer covers', async () => {
    const { log } = drawingByHand()
    const layer = layerOf(300, 200)
    washAhead(layer)
    washAhead(layer)
    await vi.waitFor(() => expect(washAt(layer)).toBeDefined())
    expect([washAt(layer)!.width, washAt(layer)!.height]).toStrictEqual([300, 200])
    expect(log.filter(each => each !== 'idle')).toStrictEqual(['0,0', '125,0', '250,0', '0,125', '125,125', '250,125'])
    expect(washAt(layerOf(600, 400))).toBeUndefined()
  })

  it('throws away a raster that lands after another size was asked for', async () => {
    const { log } = drawingByHand()
    const now = layerOf(250, 100)
    washAhead(layerOf(500, 400))
    washAhead(now)
    await vi.waitFor(() => expect(log.filter(each => each !== 'idle')).toHaveLength(18))
    await flushPromises()
    expect(washAt(now)!.width).toBe(250)
  })

  it('rasters no grain for the take where no layer is laid out', () => {
    const { log } = drawingByHand()
    washAhead(null)
    washAhead(layerOf(0, 0))
    expect(log).toStrictEqual([])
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
