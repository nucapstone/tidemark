// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { type VNode, computed, defineComponent, h, nextTick, ref } from 'vue'

import { Scene } from '../../../../../docs/classroom/presentations/beats/scene.ts'
import { RECORDING } from '../../../../../docs/.vitepress/lib/shared/talk/recorded.ts'
import { useStage } from '../../../../../docs/.vitepress/theme/components/talk/stage.ts'
import { NAMES } from '../../../../../docs/.vitepress/theme/components/talk/stops.ts'
import { after } from '../../../common/harness/mounting.ts'
import { hearing } from '../../../common/presentations/audio.ts'
import { framed, staging, test } from '../../../common/presentations/stage.ts'

/** Mounts the stage hook alone, on a player paused at the start of the talk. */
function hosted() {
  staging()
  hearing()
  const playing = ref(false)
  const stepped = ref(false)
  const shown = ref({ beat: 0, slide: 0 })
  const player = document.createElement('audio')
  const audio = ref<HTMLAudioElement | undefined>(player)
  Object.defineProperty(player, 'currentTime', { value: 0, writable: true })
  const playback: Parameters<typeof useStage>[2] = {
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

describe('the talk page stage hook', () => {
  test('mounts the stage, tracks playback frames, handles seeks, and disposes on unmount', async () => {
    const { audio, playing, shown, stepped, wrapper } = hosted()
    await nextTick()
    expect(wrapper.find('svg.tk-slide').exists()).toBe(true)
    playing.value = true
    await nextTick()
    await after(32)
    stepped.value = true
    shown.value = { beat: 1, slide: 0 }
    await nextTick()
    audio.value!.dispatchEvent(new Event('seeked'))
    await nextTick()
    playing.value = false
    await nextTick()
    wrapper.unmount()
    expect(wrapper.find('svg.tk-slide').exists()).toBe(false)
  })

  test('keeps the slide on the stage until a jump’s slide has loaded', async () => {
    const { shown, stepped, wrapper } = hosted()
    await nextTick()
    const labels = () => wrapper.findAll('svg.tk-slide').map(svg => svg.attributes('aria-label'))
    stepped.value = true
    shown.value = { beat: 0, slide: 5 }
    await nextTick()
    expect(labels()).toStrictEqual([NAMES[0]])
    await vi.waitFor(() => expect(labels()).toContain(NAMES[5]))
    expect(labels()).not.toContain(NAMES[0])
    wrapper.unmount()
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
