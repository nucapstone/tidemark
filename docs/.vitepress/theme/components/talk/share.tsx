import { useEventListener }                                         from '@vueuse/core'
import { type PropType, type Ref, type VNode, defineComponent, onMounted, ref } from 'vue'

import { addressOf } from '../../../lib/shared/talk/recording.ts'

/**
 * Share the native playhead at the instant of the press, keeping its state
 * isolated from `RecordedTalk` and refreshing the shown address only on pause
 * or seek so playback does not trigger repeated full-tree renders.
 */
export const ShareMoment = defineComponent({
  name  : 'ShareMoment',
  props : { audio: { required: true, type: Object as PropType<Ref<HTMLAudioElement | undefined>> } },

  setup(props) {
    const address = (): string => new URL(addressOf(props.audio.value?.currentTime ?? 0), location.href).href
    const link    = ref('')
    const manual  = ref('')
    const copied  = ref('')
    const writing = ref(false)
    const update  = (): void => { link.value = address() }
    onMounted(update)
    useEventListener(props.audio, ['pause', 'seeked'], update)
    const copy = async (): Promise<void> => {
      if (writing.value) return
      const moment  = address()
      link.value    = moment
      writing.value = true
      manual.value  = ''
      copied.value  = ''
      try {
        await navigator.clipboard.writeText(moment)
        copied.value = new URL(moment).hash
      } catch {
        manual.value = moment
      } finally {
        writing.value = false
      }
    }
    return (): VNode => (
      <div class='grid min-w-0 gap-6'>
        <div class='flex flex-wrap items-center gap-8'>
          <button aria-disabled={writing.value} class='tm-button' onClick={() => { void copy() }} type='button'>
            Copy link
          </button>
          <span aria-live='polite' class='text-14 text-quiet'>{copied.value && `Copied ${copied.value}`}</span>
        </div>
        {manual.value
          ? <div class='grid gap-4 text-14 text-quiet'>
              <span role='status'>Copy this link manually</span>
              <input
                aria-label='Link to this moment'
                class='w-full min-w-0 rounded-8 border border-rule bg-page px-8 py-4 font-numerals text-14 text-ink'
                readonly
                value={manual.value}
              />
            </div>
          : <span class='font-numerals text-12 wrap-anywhere text-quiet'>{link.value}</span>}
      </div>
    )
  }
})
