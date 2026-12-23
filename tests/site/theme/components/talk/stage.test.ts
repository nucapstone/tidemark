// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { type VNode, computed, defineComponent, h, nextTick, ref } from 'vue'

import { drawings } from '../../../../../docs/.vitepress/theme/components/talk/drawings.ts'
import type { Playback } from '../../../../../docs/.vitepress/theme/components/talk/playback.ts'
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
    stepped.value = true
    shown.value = { beat: 0, slide: 5 }
    await nextTick()
    expect(labels()).toStrictEqual([NAMES[0]])
    await vi.waitFor(() => expect(labels()).toContain(NAMES[5]))
    expect(labels()).not.toContain(NAMES[0])
    wrapper.unmount()
  })
})
