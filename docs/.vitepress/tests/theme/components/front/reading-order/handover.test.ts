// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { type Ref, ref }        from 'vue'

import { Handover } from '../../../../../theme/components/front/reading-order/handover.ts'

/**
 * A plate holding one layer for each of three sections, with the handover over
 * it, what hands it each moment of water falling toward a rung at 0, and how
 * much each layer shows, where nothing means the layer's class decides.
 */
interface Handed {
  at       : Ref<number>
  follow   : (y: number) => void
  handover : Handover
  shown    : () => string[]
}

function handed(): Handed {
  const plate = document.createElement('div')
  plate.innerHTML = [0, 1, 2].map(section => `<div data-section="${section}"></div>`).join('')
  const at       = ref(0)
  const handover = new Handover(ref(plate), at)
  return {
    at       : at,
    follow   : y => { handover.follow({ a: 0, v: 0, y }, 0) },
    handover : handover,
    shown    : () => [...plate.querySelectorAll<HTMLElement>('[data-section]')]
      .map(layer => layer.style.opacity)
  }
}

describe('handing the plate over', () => {
  it('shows the new section by the share of the way the water has come and the old one by the rest', () => {
    const { at, follow, shown } = handed()
    at.value = 1
    follow(100)
    const began = shown()
    follow(25)
    expect([began, shown()]).toStrictEqual([['1', '0', ''], ['0.25', '0.75', '']])
  })

  it('leaves the plate to its classes once the water reaches the rung, however it swings back', () => {
    const { at, follow, shown } = handed()
    at.value = 1
    follow(100)
    follow(-4)
    const reached = shown()
    follow(3)
    expect([reached, shown()]).toStrictEqual([['', '', ''], ['', '', '']])
  })

  it('carries on from what a section shows when the reader turns back to it', () => {
    const { at, follow, shown } = handed()
    at.value = 1
    follow(100)
    follow(75)
    at.value = 0
    follow(75)
    expect(shown()).toStrictEqual(['0.75', '0.25', ''])
  })

  it('hands a third section over from whichever of the two shows most', () => {
    const { at, follow, shown } = handed()
    at.value = 1
    follow(100)
    follow(25)
    at.value = 2
    follow(25)
    expect(shown()).toStrictEqual(['', '1', '0'])
  })

  it('holds where the plate is handed from and to, and the share of the way the water has come', () => {
    const { at, follow, handover } = handed()
    at.value = 2
    follow(100)
    follow(40)
    const between = [handover.from, handover.to, handover.share]
    follow(0)
    expect([between, [handover.from, handover.to, handover.share]]).toStrictEqual([[0, 2, 0.6], [0, 2, 1]])
  })
})
