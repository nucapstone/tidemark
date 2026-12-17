import { tv }                                                                 from 'tailwind-variants/lite'
import { withBase }                                                           from 'vitepress'
import { type VNode, computed, defineComponent, onMounted, ref, useId, watch } from 'vue'

import { SLIDES }                     from '../../../../classroom/presentations/2.0/talk/slides.ts'
import { RECORDING }                  from '../../../lib/shared/talk/recorded.ts'
import { addressOf, chapters }        from '../../../lib/shared/talk/recording.ts'
import { FOLDER, TRACKS }             from '../../../lib/shared/talk/tracks.ts'
import { type Playback, usePlayback } from './playback.ts'
import { useStage }                   from './stage.ts'
import { NAMES, STOPS, indexOfStop }  from './stops.ts'

/** Chapter times in minutes and whole seconds. */
const clock = (at: number): string => `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, '0')}`

/** Transcript lines grouped by slide, keeping their place in the recording. */
const LINES    = RECORDING.lines.map((line, index) => ({ ...line, index }))
const CHAPTERS = chapters(RECORDING, NAMES).map(({ at, end, text }, index) => {
  const { speaker } = SLIDES[index]!
  const name        = speaker[0]!.toUpperCase() + speaker.slice(1)
  return {
    at    : at,
    by    : name,
    lines : LINES.filter(line => line.at >= at && line.at < end),
    title : `${index + 1}. ${text}`
  }
})

/** The transcript spans both the stage and the chapter rail. */
const PARTS = tv({
  slots: {
    audio    : 'w-full min-w-0',
    base     : 'tr @container my-24',
    caption  : 'grid min-h-160 content-center gap-8 rounded-12 border border-rule bg-raised p-16 @min-660:p-20',
    chapter  : 'flex w-full cursor-pointer flex-wrap items-baseline justify-between gap-x-8 rounded-8 '
             + 'border-0 px-8 py-6 text-left font-text text-16/1.35 hover:bg-tint focus-visible:focus-ring',
    chapters : 'm-0 list-none p-0',
    deck     : 'grid min-w-0 content-start gap-12 @min-660:col-span-3 @min-1000:col-span-2',
    figure   : 'relative m-0 grid min-w-0 gap-8',
    frame    : 'w-full! border border-grid @max-660:min-w-736',
    grid     : 'grid grid-cols-1 items-start gap-16 @min-660:grid-cols-5 @min-1000:grid-cols-3',
    line     : 'w-full cursor-pointer border-0 border-l-3 bg-transparent px-10 py-4 '
             + 'text-left text-16/1.6 hover:text-ink focus-visible:focus-ring',
    lines    : 'relative col-span-full m-0 max-h-304 list-none overflow-y-auto p-4',
    meta     : 'text-12 whitespace-nowrap text-quiet not-italic tabular-nums',
    quote    : 'm-0 font-text text-18/1.25 text-balance text-ink italic @min-660:text-24/1.25',
    side     : 'grid min-w-0 gap-8 @min-660:col-span-2 @min-1000:col-span-1',
    steps    : 'flex flex-wrap items-center gap-8',
    turn     : 'tm-button disabled:pointer-events-none disabled:opacity-40'
  }
})()

/** Site audio with native controls and both WebVTT tracks. */
const player = (audio: ReturnType<typeof ref<HTMLAudioElement>>, update: () => void): VNode => (
  <audio
    aria-label='The 2.0 talk' class={PARTS.audio()} controls
    onSeeked={update} onTimeupdate={update} preload='metadata' ref={audio}
  >
    <source src={withBase(`/${FOLDER}/${RECORDING.file}`)} type='audio/webm' />
    <track default kind='captions' label='English' src={withBase(`/${TRACKS.captions}`)} srclang='en' />
    <track kind='chapters' label='Slides' src={withBase(`/${TRACKS.chapters}`)} srclang='en' />
  </audio>
)

/**
 * The figure's frame and the controls that step it a beat back or forward,
 * which stand still while the recording plays, over the slide and beat shown.
 */
const figure = (frame: ReturnType<typeof ref<HTMLElement>>, { playing, shown, step }: Playback): VNode => {
  const { beat, slide } = shown.value
  const index           = indexOfStop(shown.value)
  return (
    <figure class={PARTS.figure()}>
      <div
        aria-label='Slide'
        class='min-w-0 overflow-x-auto overscroll-x-contain focus-visible:focus-ring'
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
          disabled={playing.value || index === STOPS.length - 1}
          onClick={() => { step(1) }}
          type='button'
        >
          Next beat<span aria-hidden='true'> →</span>
        </button>
        <span aria-live='polite' class='caps text-quiet'>{`${NAMES[slide]}, beat ${beat + 1}`}</span>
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

/** Show the chapter title between spoken lines, announcing only the current line. */
function caption(slide: number, spoken: number): VNode {
  const chapter = CHAPTERS[slide]!
  const line    = RECORDING.lines[spoken]
  const next    = line && RECORDING.lines[spoken + 1]
  return (
    <div class={PARTS.caption()}>
      <span class='caps text-quiet'>{`${chapter.by} · ${clock(line?.at ?? chapter.at)}`}</span>
      <div aria-live='polite'>{line && <p class={PARTS.quote()}>{line.words}</p>}</div>
      {!line && <span>{chapter.title}</span>}
      {next && <p class='m-0 text-15/1.5 text-quiet'>Next · {next.words}</p>}
    </div>
  )
}

/** Each chapter's title, speaker and start time. */
const rail = ({ playSlide, shown }: Playback): VNode => (
  <nav aria-label='Chapters'>
    <ol class={PARTS.chapters()}>
      {CHAPTERS.map(({ at, by, title }, slide) => {
        const here = shown.value.slide === slide
        return (
          <li key={at}>
            <button
              aria-current={here ? 'true' : undefined}
              class={[PARTS.chapter(), here ? 'bg-tint text-link italic' : 'bg-transparent text-ink']}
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
  CHAPTERS.map(({ at, by, lines, title }) => (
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
 * Share the native playhead at the instant of the press. A refused write
 * leaves that same address available even as the recording plays on.
 */
function sharing(audio: ReturnType<typeof ref<HTMLAudioElement>>) {
  const address = (): string => new URL(addressOf(audio.value?.currentTime ?? 0), location.href).href
  const link    = ref('')
  const manual  = ref('')
  const copied  = ref('')
  const writing = ref(false)
  const update  = (): void => { link.value = address() }
  onMounted(update)
  const copy = async (): Promise<void> => {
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
  const share = (): VNode => (
    <div class='grid min-w-0 gap-6'>
      <div class={PARTS.steps()}>
        <button aria-disabled={writing.value} class='tm-button' onClick={() => { void copy() }} type='button'>Copy link</button>
        <span aria-live='polite' class='text-14 text-quiet'>{copied.value && `Copied ${copied.value}`}</span>
      </div>
      {manual.value
        ? <div class='text-14 text-quiet'>
            <span role='status'>Copy this link manually</span>
            <input aria-label='Link to this moment' class='w-full min-w-0 text-ink' readonly value={manual.value} />
          </div>
        : <span class='text-12 wrap-anywhere text-quiet'>{link.value}</span>}
    </div>
  )
  return { share, update }
}

/**
 * Center the current line, or the chapter's opening in a pause. Keyboard
 * activation also takes the reader there, so Tab can continue from that line.
 */
function drawer(playback: Playback) {
  const open   = ref(false)
  const lines  = ref<HTMLOListElement>()
  const slide  = computed(() => playback.shown.value.slide)
  const spoken = computed(() => playback.stepped.value ? -1 : playback.spoken.value)
  let keyboard = false
  const toggle = (event: MouseEvent): void => {
    keyboard   = event.detail === 0
    open.value = !open.value
  }
  watch([open, slide, spoken], ([visible, chapter, index], [wasOpen, before]) => {
    const list = lines.value
    if (!visible || !list || list.contains(document.activeElement)) return
    if (index < 0 && wasOpen && chapter === before) return
    const current = list.querySelector<HTMLButtonElement>('[aria-current]')
    const top     = list.children[chapter] as HTMLElement
    list.scrollTop = current ? current.offsetTop - list.clientHeight / 2 : top.offsetTop
    if (!wasOpen && keyboard) (current ?? top.querySelector('button'))?.focus()
  }, { flush: 'post' })
  return { lines, open, slide, spoken, toggle }
}

/** The stage follows the recording until a reader steps through it while paused. */
export const RecordedTalk = defineComponent({
  name: 'RecordedTalk',

  setup() {
    const audio    = ref<HTMLAudioElement>()
    const frame    = ref<HTMLElement>()
    const panel    = useId()
    const playback = usePlayback(audio)
    const { share, update } = sharing(audio)
    const { lines, open, slide, spoken, toggle } = drawer(playback)
    useStage(frame, () => playback.shown.value, playback, audio)

    return (): VNode => (
      <section aria-label='The recorded talk' class={PARTS.base()}>
        <div class={PARTS.grid()}>
          <div class={PARTS.deck()}>
            {figure(frame, playback)}
            {player(audio, update)}
            {slidePlayer(playback)}
            {caption(slide.value, spoken.value)}
          </div>
          <div class={PARTS.side()}>
            <span class='caps text-quiet'>Chapters</span>
            {rail(playback)}
            <button
              aria-controls={panel}
              aria-expanded={open.value}
              class='tm-button justify-self-start'
              onClick={toggle}
              type='button'
            >
              {open.value ? 'Close the transcript' : 'Open the transcript'}
            </button>
            {share()}
          </div>
          <ol aria-label='Transcript' class={PARTS.lines()} hidden={!open.value} id={panel} ref={lines}>
            {open.value && transcript(spoken.value, playback.seek)}
          </ol>
        </div>
      </section>
    )
  }
})
