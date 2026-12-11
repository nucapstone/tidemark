import { tv }                                      from 'tailwind-variants/lite'
import { withBase }                                from 'vitepress'
import { type VNode, defineComponent, ref, watch } from 'vue'

import { RECORDING }                  from '../../../lib/shared/talk/recorded.ts'
import { chapters }                   from '../../../lib/shared/talk/recording.ts'
import { FOLDER, TRACKS }             from '../../../lib/shared/talk/tracks.ts'
import { type Playback, usePlayback } from './playback.ts'
import { useStage }                   from './stage.ts'
import { NAMES, STOPS, indexOfStop }  from './stops.ts'

/**
 * The page's parts: the recording beside the figure of the slide it is at,
 * over the chapters and the transcript, whose line being spoken stands in the
 * ink with a rule along its edge.
 */
const PARTS = tv({
  slots: {
    base     : 'tr @container my-24 grid gap-16',
    chapter  : 'tm-button w-full justify-start text-left aria-current:border-link aria-current:text-link',
    chapters : 'm-0 grid list-none gap-6 p-0',
    deck     : 'grid gap-16 @min-1000:grid-cols-cycle',
    figure   : 'relative m-0 grid gap-8',
    frame    : 'w-full! border border-grid',
    heading  : 'm-0 caps text-quiet',
    line     : 'w-full cursor-pointer border-0 border-l-3 border-transparent bg-transparent px-10 py-4 '
             + 'text-left text-16/1.5 text-quiet hover:text-ink focus-visible:focus-ring '
             + 'aria-current:border-link aria-current:text-ink',
    lines    : 'm-0 max-h-304 list-none overflow-y-auto p-0',
    steps    : 'flex flex-wrap items-center gap-8',
    turn     : 'tm-button disabled:pointer-events-none disabled:opacity-40',
    video    : 'w-full bg-ink'
  }
})()

/**
 * The recording over its two WebVTT tracks, served from the site, under the
 * player's own controls.
 */
const player = (video: ReturnType<typeof ref<HTMLVideoElement>>): VNode => (
  <video class={PARTS.video()} controls preload='metadata' ref={video}>
    <source src={withBase(`/${FOLDER}/${RECORDING.file}`)} type='video/webm' />
    <track default kind='captions' label='English' src={withBase(`/${TRACKS.captions}`)} srclang='en' />
    <track kind='chapters' label='Slides' src={withBase(`/${TRACKS.chapters}`)} srclang='en' />
  </video>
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
      <div class={PARTS.frame()} ref={frame} />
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

/**
 * A run of buttons under `heading`, each seeking the recording to its moment,
 * the one `current` marks standing out.
 */
const seeking = (
  heading : string,
  rows    : readonly { at: number, text: string }[],
  current : number,
  seek    : Playback['seek'],
  [list, item] = [PARTS.chapters(), PARTS.chapter()]
): VNode => (
  <div>
    <h3 class={PARTS.heading()}>{heading}</h3>
    <ol class={list}>
      {rows.map(({ at, text }, index) => (
        <li>
          <button aria-current={current === index ? 'true' : undefined} class={item} onClick={() => { seek(at) }} type='button'>
            {text}
          </button>
        </li>
      ))}
    </ol>
  </div>
)

/**
 * The recorded talk: the recording on the site's own origin under its
 * captions and chapters tracks, beside the figure of the slide it stands at,
 * drawn from the slide's own module at the beat it holds, over a list of its
 * chapters, each seeking the recording to its slide, and the transcript,
 * whose line being spoken is marked and which seeks to a line on a press.
 * While the recording plays the figure follows it, and once it pauses the
 * figure's controls step it through the beats, the next play returning it to
 * the recording's beat. A moment pressed or paused on is set in the page's
 * address, which opens the page there.
 */
export const RecordedTalk = defineComponent({
  name: 'RecordedTalk',

  setup() {
    const video    = ref<HTMLVideoElement>()
    const frame    = ref<HTMLElement>()
    const root     = ref<HTMLElement>()
    const playback = usePlayback(video)
    useStage(frame, () => playback.shown.value, () => !playback.playing.value)
    watch(playback.spoken, index => {
      const list = root.value?.querySelectorAll('ol')[1]
      const line = list?.querySelectorAll('li')[index]
      if (line && list) list.scrollTop = line.offsetTop - list.offsetTop - list.clientHeight / 2
    })

    return (): VNode => (
      <section aria-label='The recorded talk' class={PARTS.base()} ref={root}>
        <div class={PARTS.deck()}>
          {player(video)}
          {figure(frame, playback)}
        </div>
        {seeking('Chapters', chapters(RECORDING, NAMES).map(({ at, text }, index) => ({ at, text: `${index + 1}. ${text}` })),
          playback.shown.value.slide, playback.seek)}
        {seeking('Transcript', RECORDING.lines.map(({ at, words }) => ({ at, text: words })),
          playback.spoken.value, playback.seek, [PARTS.lines(), PARTS.line()])}
      </section>
    )
  }
})
