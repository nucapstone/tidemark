import { Collapsible }                                                            from '@tidemark/kit/controls'
import { tv }                                                                     from 'tailwind-variants/lite'
import { withBase }                                                               from 'vitepress'
import { type VNode, computed, defineComponent, mergeProps, onMounted, ref, watch } from 'vue'

import { linked }                     from '../../../lib/shared/site/sheets.ts'
import { FOLDER, TALK_SHEET, TRACKS } from '../../../lib/shared/talk/tracks.ts'
import { type Playback, usePlayback } from './playback.ts'
import { ShareMoment }                from './share.tsx'
import { useStage }                   from './stage.ts'
import * as stops                     from './stops.ts'

/** Chapter times in minutes and whole seconds. */
const clock = (at: number): string => `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, '0')}`

/** The transcript spans both the stage and the chapter rail. */
const PARTS = tv({
  slots: {
    audio    : 'w-full min-w-0',
    base     : 'tr @container my-24',
    caption  : 'grid min-h-160 content-center gap-8 rounded-12 border border-rule bg-raised p-16 @min-660:p-20',
    chapter  : 'flex w-full cursor-pointer flex-wrap items-baseline justify-between gap-x-8 rounded-8 '
             + 'border-0 border-l-3 px-8 py-6 text-left font-text text-16/1.35 hover:bg-tint focus-visible:focus-ring',
    chapters : 'm-0 list-none p-0',
    deck     : 'grid min-w-0 content-start gap-12 @min-660:col-span-3 @min-1000:col-span-2',
    figure   : 'relative m-0 grid min-w-0 gap-8',
    frame    : 'w-full! border border-grid @max-660:min-w-736',
    grid     : 'grid grid-cols-1 items-start gap-16 @min-660:grid-cols-5 @min-1000:grid-cols-3',
    line     : 'w-full cursor-pointer border-0 border-l-3 bg-transparent px-10 py-4 '
             + 'text-left text-16/1.6 hover:text-ink focus-visible:focus-ring',
    lines    : 'relative col-span-full m-0 max-h-304 list-none overflow-y-auto p-4',
    meta     : 'caps whitespace-nowrap text-quiet not-italic tabular-nums',
    quote    : 'm-0 font-text text-18/1.25 text-balance text-ink italic @min-660:text-24/1.25',
    side     : 'grid min-w-0 gap-8 @min-660:col-span-2 @min-1000:col-span-1',
    steps    : 'flex flex-wrap items-center gap-8',
    turn     : 'tm-button disabled:pointer-events-none disabled:opacity-40'
  }
})()

/** Site audio with native controls and both WebVTT tracks. */
const player = (audio: ReturnType<typeof ref<HTMLAudioElement>>): VNode => (
  <audio aria-label='The 2.0 talk' class={PARTS.audio()} controls preload='metadata' ref={audio}>
    <source src={withBase(`/${FOLDER}/${stops.FILE}`)} type='audio/webm' />
    <track default kind='captions' label='English' src={withBase(`/${TRACKS.captions}`)} srclang='en' />
    <track kind='chapters' label='Slides' src={withBase(`/${TRACKS.chapters}`)} srclang='en' />
  </audio>
)

/** Pan the slide viewport horizontally on ArrowLeft and ArrowRight in every engine. */
function pan(event: KeyboardEvent): void {
  const by = event.key === 'ArrowRight' ? 48 : event.key === 'ArrowLeft' ? -48 : 0
  if (!by) return
  const box = event.currentTarget as HTMLElement
  if (box.scrollWidth <= box.clientWidth) return
  event.preventDefault()
  box.scrollLeft += by
}

/**
 * The figure's frame and the controls that step it a beat back or forward,
 * which stand still while the recording plays, over the slide and beat shown.
 */
const figure = (frame: ReturnType<typeof ref<HTMLElement>>, { playing, shown, step }: Playback): VNode => {
  const { beat, slide } = shown.value
  const index           = stops.indexOfStop(shown.value)
  return (
    <figure class={PARTS.figure()}>
      <div
        aria-label='Slide'
        class='min-w-0 overflow-x-auto overscroll-x-contain focus-visible:focus-ring'
        onKeydown={pan}
        role='region'
        tabindex={0}
      >
        <div class={PARTS.frame()} ref={frame} />
      </div>
      <figcaption class={PARTS.steps()}>
        <button class={PARTS.turn()} disabled={playing.value || index === 0} onClick={() => { step(-1) }} type='button'>
          <span aria-hidden='true'>← </span>Previous beat
        </button>
        <button
          class={PARTS.turn()}
          disabled={playing.value || index === stops.STOPS.length - 1}
          onClick={() => { step(1) }}
          type='button'
        >
          Next beat<span aria-hidden='true'> →</span>
        </button>
        <span aria-live='polite' class='caps text-quiet'>{`${stops.NAMES[slide]}, beat ${beat + 1}`}</span>
      </figcaption>
    </figure>
  )
}

/** Play the slide in view, leaving continuous playback to the native controls. */
const slidePlayer = ({ playSlide, single }: Playback): VNode => (
  <div class={PARTS.steps()}>
    <button class='tm-button' onClick={() => { playSlide() }} type='button'>Play this slide</button>
    {single.value && <span class='caps text-quiet' role='status'>Playing this slide only</span>}
  </div>
)

/**
 * Show the chapter title between spoken lines, announcing the current line
 * only while paused so a screen reader does not speak over the audio track.
 */
function caption(slide: number, spoken: number, playing: boolean): VNode {
  const chapter = stops.CHAPTERS[slide]!
  const line    = stops.LINES[spoken]
  const next    = line && stops.LINES[spoken + 1]
  return (
    <div class={PARTS.caption()}>
      <span class='caps text-quiet'>{`${chapter.by} · ${clock(line?.at ?? chapter.at)}`}</span>
      <div aria-live={playing ? 'off' : 'polite'}>{line && <p class={PARTS.quote()}>{line.words}</p>}</div>
      {!line && <span>{chapter.title}</span>}
      {next && <p class='m-0 text-15/1.5 text-quiet'>Next · {next.words}</p>}
    </div>
  )
}

/** Each chapter's title, speaker and start time. */
const rail = ({ playSlide, shown }: Playback): VNode => (
  <nav aria-label='Chapters'>
    <ol class={PARTS.chapters()}>
      {stops.CHAPTERS.map(({ at, by, title }, slide) => {
        const here = shown.value.slide === slide
        return (
          <li key={at}>
            <button
              aria-current={here ? 'true' : undefined}
              class={[PARTS.chapter(), here ? 'border-link bg-tint text-link italic' : 'border-transparent bg-transparent text-ink']}
              onClick={() => { playSlide(slide) }}
              type='button'
            >
              <span>{title}</span>
              <span class={PARTS.meta()}>{`${by} · ${clock(at)}`}</span>
            </button>
          </li>
        )
      })}
    </ol>
  </nav>
)

/** Transcript lines that seek the recording, grouped under chapter headings. */
const transcript = (spoken: number, seek: Playback['seek']): VNode[] =>
  stops.CHAPTERS.map(({ at, by, lines, title }) => (
    <li key={at}>
      <span class='block py-8 caps text-quiet'>{`${title} · ${by} · ${clock(at)}`}</span>
      {lines.map(line => (
        <button
          aria-current={line.index === spoken ? 'true' : undefined}
          class={[PARTS.line(), line.index === spoken ? 'border-link text-ink' : 'border-transparent text-quiet']}
          key={line.at}
          onClick={() => { seek(line.at) }}
          type='button'
        >
          {line.words}
        </button>
      ))}
    </li>
  ))

/**
 * Center the current line, or the chapter's opening in a pause. Keyboard
 * activation also takes the reader there, so Tab can continue from that line.
 */
function drawer(playback: Playback) {
  const open   = ref(false)
  const fold   = new Collapsible(open)
  const lines  = ref<HTMLOListElement>()
  const slide  = computed(() => playback.shown.value.slide)
  const spoken = computed(() => playback.stepped.value ? -1 : playback.spoken.value)
  let keyboard = false
  const note   = (event: MouseEvent): void => { keyboard = event.detail === 0 }
  watch([open, slide, spoken], ([visible, chapter, index], [wasOpen, before]) => {
    const list = lines.value
    if (!visible || !list || list.contains(document.activeElement)) return
    if (index < 0 && wasOpen && chapter === before) return
    const current = list.querySelector<HTMLButtonElement>('[aria-current]')
    const top     = list.children[chapter] as HTMLElement
    list.scrollTop = current ? current.offsetTop - list.clientHeight / 2 : top.offsetTop
    if (!wasOpen && keyboard) (current ?? top.querySelector('button'))?.focus()
  }, { flush: 'post' })
  return { fold, lines, note, open, slide, spoken }
}

/** The stage follows the recording until a reader steps through it while paused. */
export const RecordedTalk = defineComponent({
  name: 'RecordedTalk',

  setup() {
    const audio    = ref<HTMLAudioElement>()
    const frame    = ref<HTMLElement>()
    const playback = usePlayback(audio)
    const { fold, lines, note, open, slide, spoken } = drawer(playback)
    onMounted(() => { void linked(`/${TALK_SHEET}`) })
    useStage(frame, () => playback.shown.value, playback, audio)

    return (): VNode => (
      <section aria-label='The recorded talk' class={PARTS.base()}>
        <div {...fold.root} class={PARTS.grid()}>
          <div class={PARTS.deck()}>
            {figure(frame, playback)}
            {player(audio)}
            {slidePlayer(playback)}
            {caption(slide.value, spoken.value, playback.playing.value)}
          </div>
          <div class={PARTS.side()}>
            <span class='caps text-quiet'>Chapters</span>
            {rail(playback)}
            <button {...mergeProps(fold.trigger, { class: 'tm-button justify-self-start', onClick: note })}>
              {open.value ? 'Close the transcript' : 'Open the transcript'}
            </button>
            <ShareMoment audio={audio} />
          </div>
          <ol {...fold.content()} aria-label='Transcript' class={PARTS.lines()} hidden={!open.value} ref={lines}>
            {open.value && transcript(spoken.value, playback.seek)}
          </ol>
        </div>
      </section>
    )
  }
})
