import { Collapsible } from '@tidemark/kit/controls'
import { useEventListener, useMediaQuery, useMounted } from '@vueuse/core'
import { type Ref, type VNode, computed, defineComponent, onMounted, ref, useId, watch } from 'vue'

import { linked } from '../../../lib/shared/site/sheets.ts'
import { TALK_SHEET } from '../../../lib/shared/talk/tracks.ts'
import {
  FactLeaders,
  IconZoom,
  TranscriptSheet,
  audioElement,
  captionFoot,
  controlRow,
  linkedFact,
  morePanel,
  stepBeat,
  stepSlide,
  talkTools,
  useLinkedFact
} from './chrome.tsx'
import { type Playback, usePlayback } from './playback.ts'
import { VoiceTracks } from './rail.tsx'
import { useStage } from './stage.ts'
import { CHAPTERS, hueClass } from './stops.ts'

function useTalkKeys(root: Ref<HTMLElement | undefined>, playback: Playback, onTranscript: () => void): void {
  useEventListener(typeof document === 'undefined' ? undefined : document, 'keydown', (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
    const target = event.target instanceof Element ? event.target : null
    if (target && target !== document.body && !root.value?.contains(target)) return
    if (target?.closest('input, textarea, select, a, [contenteditable]')) return
    if (event.repeat && /^[ mMtT]$/u.test(event.key)) {
      event.preventDefault()
      return
    }
    const cur = CHAPTERS[playback.shown.value.slide]!
    if (event.key === ' ') {
      if (target?.closest('button, a, summary, [role="button"]')) return
      event.preventDefault()
      playback.togglePlay()
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      stepBeat(playback, 1)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      stepBeat(playback, -1)
    } else if (event.key === ']') {
      event.preventDefault()
      stepSlide(playback, 1)
    } else if (event.key === '[') {
      event.preventDefault()
      stepSlide(playback, -1)
    } else if (/^[1-9]$/u.test(event.key) && Number(event.key) - 1 < cur.beats.length) {
      event.preventDefault()
      playback.go({ beat: Number(event.key) - 1, slide: playback.shown.value.slide })
    } else if (event.key === 't' || event.key === 'T') {
      event.preventDefault()
      onTranscript()
    } else if (event.key === 'm' || event.key === 'M') {
      event.preventDefault()
      playback.toggleMute()
    }
  })
}

function pan(event: KeyboardEvent): void {
  const box = event.currentTarget as HTMLElement
  if (box.scrollWidth <= box.clientWidth) return
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  box.scrollLeft += event.key === 'ArrowRight' ? 48 : -48
}

function useZoom(root: Ref<HTMLElement | undefined>): Ref<boolean> {
  const zoomed = ref(false)
  watch(
    zoomed,
    enlarged => {
      const target = enlarged ? '.tm-talk-viewport' : '.tm-talk-zoom'
      root.value?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true })
    },
    { flush: 'post' }
  )
  return zoomed
}

function useTranscriptFocus(
  root: Ref<HTMLElement | undefined>,
  sheetRef: Ref<HTMLElement | undefined>,
  open: Ref<boolean>
): void {
  watch(
    open,
    visible => {
      if (!visible) {
        const trigger = root.value?.querySelector<HTMLButtonElement>('.tm-talk-bar-transcript')
        // A closed More panel hides its button, which leaves More as the way back to it.
        const back = trigger?.closest('[hidden]')
          ? root.value?.querySelector<HTMLButtonElement>('.tm-talk-bar-more')
          : trigger
        back?.focus()
        return
      }
      const sheet = sheetRef.value
      const line =
        sheet?.querySelector<HTMLButtonElement>('button[aria-current]') ??
        sheet?.querySelector<HTMLButtonElement>('.tm-talk-tslide-on button')
      line?.focus({ preventScroll: true })
      line?.scrollIntoView({ behavior: 'instant', block: 'center' })
    },
    { flush: 'post' }
  )
}

function stageFigure(frame: Ref<HTMLElement | undefined>, playback: Playback, zoomed: Ref<boolean>): VNode {
  return (
    <figure class='tm-talk-stage'>
      <div
        aria-label='Slide'
        class={['tm-talk-viewport', zoomed.value && 'tm-talk-zoomed']}
        onKeydown={pan}
        role='region'
        tabindex={zoomed.value ? 0 : undefined}
      >
        <div class='tm-talk-frame' ref={frame} />
      </div>
      <button
        aria-label='Zoom slide'
        aria-pressed={zoomed.value}
        class='tm-talk-zbtn tm-talk-zoom'
        onClick={() => {
          zoomed.value = !zoomed.value
        }}
        title={zoomed.value ? 'Fit slide' : 'Zoom slide'}
        type='button'
      >
        <IconZoom zoomed={zoomed.value} />
        <span>ZOOM</span>
      </button>
    </figure>
  )
}

function transcript(
  playback: Playback,
  fold: Collapsible,
  open: boolean,
  sheetRef: Ref<HTMLElement | undefined>,
  toggle: () => void
): VNode {
  return (
    <TranscriptSheet
      contentProps={fold.content(true)}
      onClose={toggle}
      onSeek={playback.seek}
      open={open}
      sheetRef={sheetRef}
      slide={playback.shown.value.slide}
      spoken={playback.spoken.value}
    />
  )
}

/** What the slide and the words beside it read. */
interface Parts {
  readonly frame: Ref<HTMLElement | undefined>
  readonly scrubbing: Ref<boolean>
  readonly selected: ReturnType<typeof useLinkedFact>
  readonly zoomed: Ref<boolean>
}

/** Whether the transcript is open, and whether the row's buttons sit behind More. */
function useFolding() {
  const open = ref(false)
  const fold = new Collapsible(open)
  const more = { id: useId(), open: ref(false) }
  const narrow = useMediaQuery('(width < 60rem)')
  const mounted = useMounted()
  // The server renders the wide row, so a narrow screen folds its buttons away only once mounted.
  const folded = computed(() => mounted.value && narrow.value)
  const toggle = (): void => {
    fold.setOpen(!open.value)
  }
  return { fold, folded, more, open, toggle }
}

/** The slide over its words and controls, with the leaders from the fact cards. */
function instrument(
  playback : ReturnType<typeof usePlayback>,
  parts    : Parts,
  tools    : Parameters<typeof controlRow>[2],
  more     : Parameters<typeof controlRow>[3]
): VNode {
  const { frame, scrubbing, selected, zoomed } = parts
  return (
    <div class='tm-talk-instrument'>
      <div class='tm-talk-slide'>{stageFigure(frame, playback, zoomed)}</div>
      <div class='tm-talk-words'>
        {linkedFact(selected)}
        {captionFoot(playback, selected)}
      </div>
      {controlRow(playback, <VoiceTracks playback={playback} scrubbing={scrubbing} />, tools, more)}
      <FactLeaders playback={playback} />
    </div>
  )
}

/** The recording, synchronized slide, sounding staff, and transcript share one playhead. */
export const RecordedTalk = defineComponent({
  name: 'RecordedTalk',

  setup() {
    const root = ref<HTMLElement>()
    const audio = ref<HTMLAudioElement>()
    const frame = ref<HTMLElement>()
    const sheetRef = ref<HTMLElement>()
    const scrubbing = ref(false)
    const zoomed = useZoom(root)
    const { fold, folded, more, open, toggle } = useFolding()
    const playback = usePlayback(audio)
    const selected = useLinkedFact(playback)
    onMounted(() => {
      void linked(`/${TALK_SHEET}`)
    })
    useStage(frame, () => playback.shown.value, playback, audio)
    useTalkKeys(root, playback, toggle)
    useTranscriptFocus(root, sheetRef, open)
    return (): VNode => {
      const shown = playback.shown.value
      const tools = talkTools(playback, audio, fold, open.value)
      return (
        <section
          aria-label='The recorded talk'
          class={['tr tm-talk', hueClass(CHAPTERS[shown.slide]!.speaker)]}
          ref={root}
        >
          {audioElement(audio)}
          <div {...fold.root} class='tm-talk-root'>
            {playback.error.value && <p role='alert'>{playback.error.value}</p>}
            {instrument(playback, { frame, scrubbing, selected, zoomed }, folded.value ? null : tools, more)}
            {morePanel(playback, folded.value ? tools : null, more)}
            {transcript(playback, fold, open.value, sheetRef, toggle)}
          </div>
        </section>
      )
    }
  }
})
