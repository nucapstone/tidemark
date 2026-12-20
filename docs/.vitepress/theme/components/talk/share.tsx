import { type PropType, type Ref, type VNode, defineComponent, ref } from 'vue'

import { addressOf }           from '../../../lib/shared/talk/recording.ts'
import { IconCheck, IconLink } from './icons.tsx'

/**
 * Compact copy-link control sharing the native playhead at the instant of the
 * press (`#t=...`), with a read-only manual copy field if the clipboard denies
 * the write.
 */
export const ShareMoment = defineComponent({
  name  : 'ShareMoment',
  props : { audio: { required: true, type: Object as PropType<Ref<HTMLAudioElement | undefined>> } },

  setup(props) {
    const address = (): string => new URL(addressOf(props.audio.value?.currentTime ?? 0), location.href).href
    const manual  = ref('')
    const copied  = ref('')
    const writing = ref(false)
    const copy    = async (): Promise<void> => {
      if (writing.value) return
      const moment  = address()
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
      <span class='tm-talk-share'>
        <button
          aria-disabled={writing.value}
          aria-label='Copy link'
          class={['tm-talk-ibtn tm-talk-ibtn-sm', copied.value && 'tm-talk-ibtn-on']}
          onClick={() => { void copy() }}
          title={copied.value ? `Copied ${copied.value}` : 'Copy link to this moment'}
          type='button'
        >
          {copied.value ? <IconCheck /> : <IconLink />}
        </button>
        <span aria-live='polite' class='tm-talk-sr'>{copied.value && `Copied ${copied.value}`}</span>
        {manual.value && (
          <input
            aria-label='Link to this moment'
            class='tm-talk-manual'
            readonly
            value={manual.value}
          />
        )}
      </span>
    )
  }
})
