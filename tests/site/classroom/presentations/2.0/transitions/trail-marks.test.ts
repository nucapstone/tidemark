// @vitest-environment happy-dom
import { describe, expect, onTestFinished, test, vi } from 'vitest'

import { washAt } from '../../../../../../docs/classroom/presentations/2.0/slides/residual-grain.ts'
import { washes } from '../../../../../../docs/classroom/presentations/2.0/transitions/trail-marks.ts'

vi.mock(import('../../../../../../docs/classroom/presentations/2.0/slides/residual-grain.ts'), { spy: true })

/**
 * The take's grain laid beside slide 6, in an ink of its own, from a raster 30
 * pixels by 20 made ahead, with the pen it is drawn through and each fill that
 * pen makes.
 */
function speckled() {
  const made = Object.assign(document.createElement('canvas'), { height: 20, width: 30 })
  vi.mocked(washAt).mockReturnValue(made)
  const fills: unknown[] = []
  const pen = {
    drawImage: vi.fn<(...drawn: unknown[]) => void>(),
    fillRect: (...box: number[]) => fills.push([pen.globalCompositeOperation, pen.fillStyle, ...box]),
    fillStyle: '',
    globalCompositeOperation: 'source-over'
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never)
  const frame = document.createElement('div')
  const last = document.createElement('div')
  frame.style.setProperty('--tm-ink', 'rgb(4, 5, 6)')
  frame.append(last)
  document.body.append(frame)
  onTestFinished(() => frame.remove())
  washes()(0.5, last)
  return { fills, frame, made, pen }
}

describe('the take’s grain from the raster made ahead', () => {
  test('draws that raster on a canvas of its size', () => {
    const { frame, made, pen } = speckled()
    const canvas = frame.querySelector('canvas')!
    expect([canvas.width, canvas.height]).toStrictEqual([30, 20])
    expect(pen.drawImage).toHaveBeenCalledExactlyOnceWith(made, 0, 0)
  })

  test('inks the specks in the page’s ink through source-in, with no noise filter', () => {
    const { fills, frame } = speckled()
    expect(fills).toStrictEqual([['source-in', 'rgb(4, 5, 6)', 0, 0, 30, 20]])
    expect(frame.querySelector('feTurbulence')).toBeNull()
  })
})
