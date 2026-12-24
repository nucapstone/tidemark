// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, onTestFinished, vi } from 'vitest'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'
import { stopAt } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recording.ts'
import { figure } from '../../../../../docs/.vitepress/theme/components/talk/figure.ts'
import { NAMES } from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { Corner } from '../../../../../docs/classroom/presentations/corner/corner.ts'
import { hearing } from '../../../common/presentations/audio.ts'
import { framed, staging, test } from '../../../common/presentations/stage.ts'

/** Which slides after the first the network refuses, and how many requests it has had. */
const net = vi.hoisted(() => ({ lost: (_slide: number): boolean => false, requests: 0 }))

vi.mock(import('../../../../../docs/.vitepress/theme/components/talk/drawings.ts'), async importOriginal => {
  const actual = await importOriginal()
  const later = actual.LATER.map(([slide, build], at) => {
    const refusing = () => {
      net.requests += 1
      return net.lost(at + 1) ? Promise.reject(new TypeError('Failed to fetch')) : slide()
    }
    return [refusing, build] as const
  })
  return { ...actual, drawings: new actual.Drawings(later) }
})

/** Lets every request end, and whatever waits on it run. */
async function settle() {
  await flushPromises()
  await vi.dynamicImportSettled()
}

/** A figure on a player that opens paused, placed again wherever a load ends. */
function paused() {
  staging()
  hearing()
  const host = framed()
  let playing = false
  let seconds = 0
  const place = (): void => {
    drawn.place(stopAt(RECORDING.slides, seconds), seconds, false, playing)
  }
  const drawn = figure(place)
  drawn.mount(host)
  onTestFinished(() => {
    drawn.dispose()
  })
  return {
    drawn,
    host,
    labels: () => [...host.querySelectorAll('svg.tk-slide')].map(svg => svg.getAttribute('aria-label')),
    /** Starts or stops playing. */
    async play(next: boolean) {
      playing = next
      place()
      await settle()
    },
    /** Seeks to `into` seconds after the recording reaches `slide`. */
    async seek(slide: number, into = 0.1) {
      seconds = RECORDING.slides[slide]![0]! + into
      place()
      await settle()
    }
  }
}

beforeEach(() => {
  net.lost = () => false
  net.requests = 0
})

// The page keeps what it has loaded, so each case loses slides no other case loads.
describe('the talk page’s figure, offline', () => {
  test('keeps the old slide, asking for the missing one once each time the talk reaches it', async () => {
    const { labels, seek } = paused()
    await seek(0)
    net.lost = () => true
    await seek(8)
    const first = net.requests
    await seek(8)
    await seek(8)
    expect(net.requests).toBe(first)
    expect(labels()).toStrictEqual([NAMES[0]])
    await seek(0)
    await seek(8)
    expect(net.requests).toBeGreaterThan(first)
  })

  test('draws the slide the words name once the network is back', async () => {
    const { drawn, labels, seek } = paused()
    await seek(0)
    net.lost = () => true
    await seek(6)
    expect(labels()).not.toContain(NAMES[6])
    net.lost = () => false
    drawn.reconnect()
    await settle()
    expect(labels()).toContain(NAMES[6])
  })
})

describe('the portrait in the talk page’s corner', () => {
  test('is reset by a native seek within one slide', async () => {
    const { drawn, seek } = paused()
    await seek(0)
    const reset = vi.spyOn(Corner.prototype, 'reset')
    drawn.seek()
    await seek(0, 0.2)
    expect(reset).toHaveBeenCalledOnce()
  })
})

describe('a slide after one that never loads', () => {
  test('is drawn landed, with no change into it', async () => {
    net.lost = slide => slide === 3
    const { host, labels, seek } = paused()
    await seek(4)
    expect(labels()).toStrictEqual([NAMES[4]])
    expect(host.querySelector<SVGElement>('path.tk-fb-rule-book')!.style.strokeDasharray).toBe('1.0000 2')
  })

  test('has nothing prepared for a press of Play at its first moment', async () => {
    net.lost = slide => slide === 9
    const { labels, seek } = paused()
    await seek(10, 0)
    vi.advanceTimersToNextFrame()
    vi.advanceTimersToNextFrame()
    expect(labels()).toStrictEqual([NAMES[10]])
  })
})

describe('a slide the network has refused', () => {
  test('is asked for again on Play, on Pause, and on a return to the tab alone', async () => {
    let requests = 0
    net.lost = slide => {
      requests += Number(slide === 12)
      return slide === 12
    }
    const { play, seek } = paused()
    const visibility = vi.spyOn(document, 'visibilityState', 'get')
    const turn = async (state: DocumentVisibilityState) => {
      visibility.mockReturnValue(state)
      document.dispatchEvent(new Event('visibilitychange'))
      await settle()
    }
    await seek(12)
    await seek(12, 0.2)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(requests).toBe(1)
    await play(true)
    await play(true)
    expect(requests).toBe(2)
    await play(false)
    expect(requests).toBe(3)
    await turn('hidden')
    expect(requests).toBe(3)
    await turn('visible')
    expect(requests).toBe(4)
  })
})

describe('the page’s return to view', () => {
  test('places nothing once the figure is disposed', () => {
    staging()
    const arrived = vi.fn<() => void>()
    const drawn = figure(arrived)
    drawn.mount(framed())
    drawn.dispose()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(arrived).not.toHaveBeenCalled()
  })
})
