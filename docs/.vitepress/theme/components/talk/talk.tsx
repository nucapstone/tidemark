import { Collapsible }                                     from '@tidemark/kit/controls'
import { useEventListener }                                from '@vueuse/core'
import { type VNode, defineComponent, onMounted, ref, watch } from 'vue'

import { linked }                     from '../../../lib/shared/site/sheets.ts'
import { TALK_SHEET }                 from '../../../lib/shared/talk/tracks.ts'
import {
  type SemanticKind,
  TranscriptSheet,
  audioElement,
  captionFoot,
  desktopRail,
  mobileBar,
  stepBeat,
  stepSlide
} from './chrome.tsx'
import { type Playback, usePlayback } from './playback.ts'
import { useStage }                   from './stage.ts'
import { CHAPTERS, hueClass }         from './stops.ts'

function useTalkKeys(playback: Playback, onTranscript: () => void): void {
  useEventListener(typeof document === 'undefined' ? undefined : document, 'keydown', (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
    const cur = CHAPTERS[playback.shown.value.slide]!
    if (event.key === ' ') {
      if (target?.closest('button, a, summary, [role="button"]')) return
      event.preventDefault()
      playback.togglePlay()
    } else if (event.key === 'ArrowRight') { event.preventDefault(); stepBeat(playback, 1) }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); stepBeat(playback, -1) }
    else if (event.key === ']') { event.preventDefault(); stepSlide(playback, 1) }
    else if (event.key === '[') { event.preventDefault(); stepSlide(playback, -1) }
    else if (/^[1-9]$/u.test(event.key) && Number(event.key) - 1 < cur.beats.length) {
      event.preventDefault()
      playback.go({ beat: Number(event.key) - 1, slide: playback.shown.value.slide })
    } else if (event.key === 't' || event.key === 'T') { event.preventDefault(); onTranscript() }
    else if (event.key === 'm' || event.key === 'M') { event.preventDefault(); playback.toggleMute() }
  })
}

function focusActiveBeat(sheet: HTMLElement | undefined): void {
  const target = sheet?.querySelector<HTMLButtonElement>('[aria-current="true"]')
    ?? sheet?.querySelector<HTMLButtonElement>('button.tm-talk-tbeat')
  target?.focus()
}

/**
 * Interactive recorded talk arranged around Take 140B: a left vertical
 * three-lane speaker timeline rail on desktop (`>= 1024px`) and a compact
 * horizontal tape on smaller screens, freeing full height for the wide 16:9
 * stage, annotated spoken caption, interactive fact tokens, and collapsible
 * full-talk transcript sheet.
 */
export const RecordedTalk = defineComponent({
  name: 'RecordedTalk',

  setup() {
    const audio     = ref<HTMLAudioElement>()
    const frame     = ref<HTMLElement>()
    const sheetRef  = ref<HTMLElement>()
    const scrubbing = ref(false)
    const focusKind = ref<SemanticKind | null>(null)
    const open      = ref(false)
    const fold      = new Collapsible(open)
    const playback  = usePlayback(audio)
    let keyboard    = false

    const noteOpen    = (event: MouseEvent): void => { keyboard = event.detail === 0 }
    const toggleFocus = (kind: SemanticKind): void => { focusKind.value = focusKind.value === kind ? null : kind }

    onMounted(() => { void linked(`/${TALK_SHEET}`) })
    useStage(frame, () => playback.shown.value, playback, audio)
    useTalkKeys(playback, () => { keyboard = true; fold.setOpen(!open.value) })
    watch(open, visible => { if (visible && keyboard) { keyboard = false; focusActiveBeat(sheetRef.value) } }, { flush: 'post' })

    return (): VNode => {
      const shown    = playback.shown.value
      const trigger  = fold.trigger as Record<string, unknown>
      const controls = typeof trigger['aria-controls'] === 'string' ? trigger['aria-controls'] : undefined
      return (
        <section aria-label='The recorded talk' class={['tr tm-talk', hueClass(CHAPTERS[shown.slide]!.speaker)]}>
          {audioElement(audio)}
          <div {...fold.root} class='tm-talk-root'>
            {mobileBar(playback, scrubbing, open.value, controls, event => { noteOpen(event); fold.setOpen(!open.value) })}
            <div class='tm-talk-layout'>
              {desktopRail(playback, scrubbing, fold, open.value, noteOpen)}
              <div class='tm-talk-main'>
                <figure class='tm-talk-stage'><div class='tm-talk-frame' ref={frame} /></figure>
                {captionFoot(playback, audio, focusKind.value, toggleFocus)}
              </div>
            </div>
            <TranscriptSheet contentProps={fold.content()} onClose={() => { fold.setOpen(false) }} onGo={playback.go} open={open.value} sheetRef={sheetRef} shown={shown} />
          </div>
        </section>
      )
    }
  }
})
