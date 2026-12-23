// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, onTestFinished, vi } from 'vitest'
import { type VNode, computed, defineComponent, h, nextTick, ref } from 'vue'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'

import { drawings } from '../../../../../docs/.vitepress/theme/components/talk/drawings.ts'
import type { Playback } from '../../../../../docs/.vitepress/theme/components/talk/playback.ts'
import { useStage } from '../../../../../docs/.vitepress/theme/components/talk/stage.ts'
import { NAMES } from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { Corner } from '../../../../../docs/classroom/presentations/corner/corner.ts'
import { after } from '../../../common/harness/mounting.ts'
import { hearing } from '../../../common/presentations/audio.ts'
import { framed, staging, test } from '../../../common/presentations/stage.ts'

/**
 * Mounts the stage hook alone, on a player paused at the start of the talk
 * whose `readyState` is the one given.
 */
function hosted(readyState = 0) {
  staging()
  hearing()
  const playing = ref(false)
  const stepped = ref(false)
  const shown = ref({ beat: 0, slide: 0 })
  const player = document.createElement('audio')
  const audio = ref<HTMLAudioElement | undefined>(player)
  Object.defineProperty(player, 'currentTime', { configurable: true, value: 0, writable: true })
  Object.defineProperty(player, 'readyState', { value: readyState })
  const playback: Pick<Playback, 'playing' | 'stepped'> = {
    playing,
    stepped: computed(() => stepped.value)
  }
  const Host = defineComponent({
    setup() {
      const frame = ref<HTMLElement>()
      useStage(frame, () => shown.value, playback, audio)
      return (): VNode => h('div', { ref: frame })
    }
  })
  return { audio, playing, shown, stepped, wrapper: mount(Host, { attachTo: framed() }) }
}

describe('the talk page stage on a link to a later slide', () => {
  // A prerendered player can hold its metadata before the page is hydrated.
  test.for([0, 1])('draws that slide first, and zero once sought there, at readyState %i', async readyState => {
    history.replaceState(null, '', `#t=${RECORDING.slides[9]![0]! + 0.1}`)
    onTestFinished(() => history.replaceState(null, '', location.pathname))
    const near = vi.spyOn(drawings, 'near')
    const { audio, wrapper } = hosted(readyState)
    await nextTick()
    expect(near.mock.calls.map(([index]) => index)).not.toContain(0)
    const labels = () => wrapper.findAll('svg.tk-slide').map(svg => svg.attributes('aria-label'))
    await vi.waitFor(() => expect(labels()).toContain(NAMES[9]))
    expect(labels()).not.toContain(NAMES[0])
    audio.value!.dispatchEvent(new Event('seeking'))
    audio.value!.dispatchEvent(new Event('seeked'))
    await vi.waitFor(() => expect(labels()).toContain(NAMES[0]))
    wrapper.unmount()
  })
})

describe('the talk page stage hook', () => {
  test('mounts the stage, tracks playback frames, handles seeks, and disposes on unmount', async () => {
    const { audio, playing, shown, stepped, wrapper } = hosted()
    await nextTick()
    await vi.waitFor(() => expect(wrapper.find('svg.tk-slide').exists()).toBe(true))
    playing.value = true
    await nextTick()
    vi.advanceTimersToNextFrame()
    stepped.value = true
    shown.value = { beat: 1, slide: 0 }
    await nextTick()
    audio.value!.dispatchEvent(new Event('seeked'))
    await nextTick()
    const read = vi.fn<() => number>(() => 0)
    Object.defineProperty(audio.value!, 'currentTime', { get: read })
    await after(32)
    expect(read).toHaveBeenCalled()
    wrapper.unmount()
    read.mockClear()
    await after(32)
    expect(read).not.toHaveBeenCalled()
    expect(wrapper.find('svg.tk-slide').exists()).toBe(false)
  })

  test('forgets failed loads when the browser comes back online, until unmounted', async () => {
    const reconnect = vi.spyOn(drawings, 'reconnect')
    const { wrapper } = hosted()
    await nextTick()
    window.dispatchEvent(new Event('online'))
    expect(reconnect).toHaveBeenCalledOnce()
    wrapper.unmount()
    window.dispatchEvent(new Event('online'))
    expect(reconnect).toHaveBeenCalledOnce()
  })

  test('keeps the slide on the stage until a jump’s slide has loaded', async () => {
    const { shown, stepped, wrapper } = hosted()
    await nextTick()
    const labels = () => wrapper.findAll('svg.tk-slide').map(svg => svg.attributes('aria-label'))
    await vi.waitFor(() => expect(labels()).toStrictEqual([NAMES[0]]))
    stepped.value = true
    shown.value = { beat: 0, slide: 5 }
    await nextTick()
    expect(labels()).toStrictEqual([NAMES[0]])
    await vi.waitFor(() => expect(labels()).toContain(NAMES[5]))
    expect(labels()).not.toContain(NAMES[0])
    wrapper.unmount()
  })
})

describe('the corner beside the talk page stage', () => {
  test('resets the corner’s portrait on a native seek within one slide', async () => {
    const { audio, wrapper } = hosted()
    await nextTick()
    const jump = async (seconds: number) => {
      audio.value!.currentTime = seconds
      audio.value!.dispatchEvent(new Event('seeked'))
      await nextTick()
    }
    await jump(10)
    const reset = vi.spyOn(Corner.prototype, 'reset')
    await jump(20)
    expect(reset).toHaveBeenCalledOnce()
    wrapper.unmount()
  })
})
