// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, onTestFinished, vi } from 'vitest'
import { type VNode, computed, defineComponent, h, nextTick, ref } from 'vue'

import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recording/recorded.ts'

import { Scene } from '../../../../../docs/classroom/presentations/beats/scene.ts'
import { drawings } from '../../../../../docs/.vitepress/theme/components/talk/drawings.ts'
import { useStage } from '../../../../../docs/.vitepress/theme/components/talk/stage.ts'
import { NAMES } from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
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
  const playback = { playing, stepped: computed(() => stepped.value) }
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
    await vi.advanceTimersByTimeAsync(32)
    expect(read).toHaveBeenCalled()
    wrapper.unmount()
    read.mockClear()
    await vi.advanceTimersByTimeAsync(32)
    expect(read).not.toHaveBeenCalled()
    expect(wrapper.find('svg.tk-slide').exists()).toBe(false)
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

describe('the talk page stage on a change around it', () => {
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
})

describe('the talk page stage when the color scheme changes', () => {
  test('draws the paused slide again when the page changes color scheme', async () => {
    const { wrapper } = hosted()
    await nextTick()
    const drew = vi.spyOn(Scene.prototype, 'frame')
    document.documentElement.classList.add('dark')
    await vi.waitFor(() => expect(drew).toHaveBeenCalled())
    wrapper.unmount()
    document.documentElement.classList.remove('dark')
  })

  test('builds a change paused midway again from the new color scheme', async () => {
    const { audio, wrapper } = hosted()
    await nextTick()
    audio.value!.currentTime = RECORDING.slides[1]![0]! + 0.5
    audio.value!.dispatchEvent(new Event('seeked'))
    const leaving = () => wrapper.element.querySelector(`svg[aria-label="${NAMES[0]}"]`)
    await vi.waitFor(() => expect(wrapper.findAll('svg.tk-slide')).toHaveLength(2))
    const drawn = leaving()
    document.documentElement.classList.add('dark')
    await vi.waitFor(() => expect(leaving()).not.toBe(drawn))
    expect(leaving()).not.toBeNull()
    wrapper.unmount()
    document.documentElement.classList.remove('dark')
  })
})
