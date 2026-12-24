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
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(4),
      height,
      width
    })
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(new Blob()))
  return { log, tiles }
}

/**
 * Stands in for a worker that answers what it is posted with `answer`, noting
 * each message and the buffers handed over with it.
 */
function workingByHand(answer?: Blob): unknown[][] {
  const posted: unknown[][] = []
  vi.stubGlobal('OffscreenCanvas', vi.fn<() => void>())
  vi.stubGlobal(
    'Worker',
    vi.fn(function () {
      let answered: ((message: { data: Blob | undefined }) => void) | undefined
      return {
        terminate: vi.fn<() => void>(),

        addEventListener(type: string, listener: (message: { data: Blob | undefined }) => void): void {
          if (type === 'message') answered = listener
        },

        postMessage(message: unknown, transfer: Transferable[]): void {
          posted.push([message, transfer])
          queueMicrotask(() => answered?.({ data: answer }))
        }
      }
    })
  )
  return posted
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
    const corners = Array.from({ length: 50 }, (_, k) => `${(k % 10) * 250},${Math.floor(k / 10) * 250}`)
    expect(log).toStrictEqual(corners.flatMap(corner => ['idle', corner]))
  })
})

describe('the raster of the grain over slide 7', () => {
  it('is encoded in a worker handed its pixels', async () => {
    drawingByHand()
    const posted = workingByHand(new Blob(['aside']))
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:aside')
    await expect(rasterAhead({})).resolves.toBe('blob:aside')
    const [[specks, transfer]] = posted as [[{ data: Uint8ClampedArray; height: number; width: number }, unknown[]]]
    expect([specks.width, specks.height]).toStrictEqual([2500, 1125])
    expect(transfer).toStrictEqual([specks.data.buffer])
    expect(HTMLCanvasElement.prototype.toBlob).not.toHaveBeenCalled()
  })

  it('is encoded on the page where the worker answers with nothing', async () => {
    drawingByHand()
    workingByHand()
    await rasterAhead({})
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledOnce()
  })
})

describe('the worker that encodes slide 7’s grain', () => {
  it('answers with nothing where its canvas is not encoded', async () => {
    const listen = vi.fn<(type: string, listener: (message: { data: unknown }) => void) => void>()
    const posted = vi.fn<(blob: Blob | null) => void>()
    vi.stubGlobal('addEventListener', listen)
    vi.stubGlobal('postMessage', posted)
    vi.stubGlobal(
      'ImageData',
      vi.fn(function () {
        return {}
      })
    )
    vi.stubGlobal(
      'OffscreenCanvas',
      vi.fn(function () {
        return {
          convertToBlob: () => Promise.reject(new Error('The canvas was not encoded')),
          getContext: () => ({ putImageData: vi.fn<() => void>() })
        }
      })
    )
    await import('../../../../../../docs/classroom/presentations/2.0/slides/residual-grain.worker.ts')

    listen.mock.calls[0]![1]({ data: { data: new Uint8ClampedArray(4), height: 1, width: 1 } })

    await vi.waitFor(() => expect(posted).toHaveBeenCalledExactlyOnceWith(null))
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
    expect(spans).toHaveLength(50)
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
    expect(log.filter(each => each !== 'idle')).toStrictEqual(['0,0', '250,0'])
    expect(washAt(layerOf(600, 400))).toBeUndefined()
  })

  it('stops drawing a raster once another size is asked for, and throws it away', async () => {
    const { tiles } = drawingByHand()
    const now = layerOf(250, 100)
    washAhead(layerOf(500, 400))
    washAhead(now)
    await vi.waitFor(() => expect(washAt(now)).toBeDefined())
    await flushPromises()
    // The first tile of each: the size left had its other three still to draw.
    expect(tiles).toHaveLength(2)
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
