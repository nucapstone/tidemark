// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import { Drawings, LATER, drawings } from '../../../../../docs/.vitepress/theme/components/talk/drawings.ts'
import { SLIDES } from '../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { GAPS } from '../../../../../docs/classroom/presentations/2.0/transitions/transitions.ts'

/** The slides whose voice rings have been asked for. */
const asked = vi.hoisted((): number[] => [])

vi.mock('../../../../../docs/.vitepress/theme/components/talk/recorded-rings.ts', () => ({
  ringsOf: (index: number) => {
    asked.push(index)
    return Promise.resolve([])
  }
}))

/**
 * A page's drawings over a network that refuses each slide in `down`, counting
 * the requests made for each slide.
 */
function network(...lost: number[]) {
  const down = new Set(lost)
  const requests = SLIDES.map(() => 0)
  const later = LATER.map(([slide, build], at) => {
    const refusing = () => {
      requests[at + 1]! += 1
      return down.has(at + 1) ? Promise.reject(new TypeError('Failed to fetch')) : slide()
    }
    return [refusing, build] as const
  })
  const page = new Drawings(later)
  /** Draws the slide at `index`, then lets every request end. */
  const near = async (index: number) => {
    await page.near(index)
    await flushPromises()
  }
  return { down, near, page, requests }
}

describe('the slide ahead of the talk', () => {
  it('is loaded with no frame waiting on it', async () => {
    const { near, page } = network()
    await near(1)
    expect(page.holds(2)).toBe(true)
  })

  it('is requested once while that request is on its way', () => {
    const { page, requests } = network()
    void page.near(2)
    void page.near(2)
    page.retry(2)
    expect(requests.slice(1, 4)).toStrictEqual([1, 1, 1])
  })
})

describe('a jump to a later slide', () => {
  it('requests that slide ahead of the one before it, and never the first', () => {
    const requested: number[] = []
    const later = LATER.map(([slide, build], at) => {
      const counted = () => {
        requested.push(at + 1)
        return slide()
      }
      return [counted, build] as const
    })
    const page = new Drawings(later)
    void page.near(5)
    expect(requested).toStrictEqual([5, 4, 6])
    expect(page.holds(0)).toBe(false)
  })
})

describe('a slide the network refuses', () => {
  it('is not requested again by the frames that follow', async () => {
    const { near, page, requests } = network(2)
    await near(2)
    await near(2)
    await near(2)
    expect(requests[2]).toBe(1)
    expect(page.holds(2)).toBe(false)
  })

  it.each([
    { from: 1, name: 'ahead of' },
    { from: 2, name: 'at' },
    { from: 3, name: 'behind' }
  ])('is requested again by a retry of the slide it is $name', async ({ from }) => {
    const { down, near, page, requests } = network(2)
    await near(2)
    down.clear()
    page.retry(from)
    await flushPromises()
    expect(requests[2]).toBe(2)
    expect(page.holds(2)).toBe(true)
  })

  it('does not hold back the slide after it, even while asked for again', async () => {
    const { page, near } = network(1)
    await near(2)
    expect(page.near(2)).toBeUndefined()
    page.retry(2)
    expect(page.near(2)).toBeUndefined()
  })
})

describe('the network’s return', () => {
  it('forgets every slide that failed', async () => {
    const { down, near, page } = network(2)
    await near(2)
    down.clear()
    page.reconnect()
    await near(2)
    expect(page.holds(2)).toBe(true)
  })

  it('has a request it overtook sent again', async () => {
    const { down, near, page, requests } = network(2)
    void page.near(2)
    page.reconnect()
    await flushPromises()
    down.clear()
    await near(2)
    expect(requests[2]).toBe(2)
    expect(page.holds(2)).toBe(true)
  })
})

describe('the talk page’s drawings', () => {
  it('names a slide the talk has no drawing of', () => {
    expect(() => drawings.at(SLIDES.length)).toThrow(`Slide ${SLIDES.length + 1} is not loaded`)
  })

  it.each(SLIDES.map(({ name }, index) => ({ index, name })))(
    'draws $name, and the change into it, as the step-through does',
    async ({ index }) => {
      await drawings.near(index)
      const { slide, take } = drawings.at(index)
      const gap = GAPS[index - 1]
      expect(slide).toBe(SLIDES[index]!.slide)
      expect([take?.name, take?.duration, take?.cue]).toStrictEqual([gap?.name, gap?.duration, gap?.cue])
      expect(drawings.near(index)).toBeUndefined()
      expect(asked).toContain(index)
    }
  )
})
