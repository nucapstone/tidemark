// @vitest-environment happy-dom
import { mount }                                              from '@vue/test-utils'
import { describe, expect }                                   from 'vitest'
import { type VNode, computed, defineComponent, h, nextTick, ref } from 'vue'

import type { Playback }             from '../../../../../docs/.vitepress/theme/components/talk/playback.ts'
import { useStage }                  from '../../../../../docs/.vitepress/theme/components/talk/stage.ts'
import { after }                     from '../../../common/harness/mounting.ts'
import { hearing }                   from '../../../common/presentations/audio.ts'
import { framed, staging, test }     from '../../../common/presentations/stage.ts'

describe('the talk page stage hook', () => {
  test('mounts the stage, tracks playback frames, handles seeks, and disposes on unmount', async () => {
    staging()
    const sound   = hearing()
    const playing = ref(false)
    const stepped = ref(false)
    const shown   = ref({ beat: 0, slide: 0 })
    const player  = Object.assign(document.createElement('audio'), {
      captureStream: () => sound.stream as unknown as MediaStream
    })
    const audio   = ref<HTMLAudioElement | undefined>(player)
    Object.defineProperty(player, 'currentTime', { value: 0, writable: true })
    const playback: Playback = {
      playSlide : () => {},
      playing,
      seek      : () => {},
      shown     : computed(() => shown.value),
      single    : computed(() => false),
      spoken    : computed(() => -1),
      step      : () => {},
      stepped   : computed(() => stepped.value)
    }
    const Host = defineComponent({
      setup() {
        const frame = ref<HTMLElement>()
        useStage(frame, () => shown.value, playback, audio)
        return (): VNode => h('div', { ref: frame })
      }
    })
    const wrapper = mount(Host, { attachTo: framed() })
    await nextTick()
    expect(wrapper.find('svg.tk-slide').exists()).toBe(true)
    playing.value = true
    await nextTick()
    await after(32)
    stepped.value = true
    shown.value   = { beat: 1, slide: 0 }
    await nextTick()
    audio.value!.dispatchEvent(new Event('seeked'))
    await nextTick()
    playing.value = false
    await nextTick()
    wrapper.unmount()
    expect(wrapper.find('svg.tk-slide').exists()).toBe(false)
  })
})
