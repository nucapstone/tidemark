import * as svg from '@tidemark/kit/drawing'
import { useElementSize } from '@vueuse/core'
import { withBase } from 'vitepress'
import { type PropType, type Ref, type VNode, computed, defineComponent, onMounted, shallowRef } from 'vue'

import { FOLDER } from '../../../lib/shared/talk/tracks.ts'
import { SpeakerDot } from './icons.tsx'
import type { Playback } from './playback.ts'
import { loudness } from './recorded-voice.ts'
import { useScrub } from './scrub.ts'
import {
  CHAPTERS,
  type Chapter,
  DURATION,
  FILE,
  PEOPLE,
  PORTRAITS,
  SPEAKERS,
  type Speaker,
  clock,
  hueClass,
  numbered,
  positionAtTime,
  ratio
} from './stops.ts'

interface Slice {
  readonly at: number
  readonly height: number
  readonly speaker: Speaker
}

/**
 * Loudness readings per second, the pixels each bar takes, and the most bars
 * the whole recording is drawn in.
 */
const PER_SECOND = 20
const PITCH = 3
const SLICES = 260

const across =(seconds: number): number => Number(svg.fixed((seconds / DURATION) * 1000, 1))

/** The middle of a speaker's track in the drawing, 24 units to a track. */
const trackAt = (speaker: Speaker): number => 12 + 24 * SPEAKERS.indexOf(speaker)

/** The playhead is a focusable slider beside the slide buttons in the tab order. */
function playhead(playback: Playback): VNode {
  const time = playback.time.value
  const speaker = CHAPTERS[playback.shown.value.slide]!.speaker
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const step = event.shiftKey ? 0.1 : 1
    const targets: Record<string, number> = {
      ArrowDown: time - step,
      ArrowLeft: time - step,
      ArrowRight: time + step,
      ArrowUp: time + step,
      End: DURATION,
      Home: 0,
      PageDown: time - 10,
      PageUp: time + 10
    }
    const target = targets[event.key]
    if (target === undefined) return
    event.preventDefault()
    playback.pause()
    playback.seek(Math.round(target * 1000) / 1000)
  }
  return (
    <span
      aria-label='Seek recording'
      aria-orientation='horizontal'
      aria-valuemax={DURATION}
      aria-valuemin={0}
      aria-valuenow={Math.round(time * 1000) / 1000}
      aria-valuetext={`${clock(time)} of ${clock(DURATION)}`}
      class='tm-talk-tnow'
      onKeydown={onKeydown}
      role='slider'
      style={{ '--tm-a': ratio(time / DURATION), '--tm-lane': SPEAKERS.indexOf(speaker) }}
      tabindex={0}
    >
      <img alt='' class='tm-talk-medallion' height='26' src={PORTRAITS[speaker]} width='26' />
    </span>
  )
}

/** Each slice's speaker, middle second, and height as a share of the loudest slice. */
function slicesOf(count: number, levels: Float32Array): Slice[] {
  const size = levels.length / count
  const heights = Array.from({ length: count }, (_, index) => {
    const span = levels.subarray(Math.floor(index * size), Math.floor((index + 1) * size))
    return Math.sqrt(span.reduce((sum, level) => sum + level ** 2, 0) / Math.max(1, span.length))
  })
  const loudest = Math.max(...heights) || 1
  return heights.map((height, index) => {
    const at = ((index + 0.5) * DURATION) / count
    return { at, height: height / loudest, speaker: positionAtTime(at).chapter.speaker }
  })
}

/** A speaker's bars for the slices already sounded. */
const bars = (slices: readonly Slice[], speaker: Speaker, time: number): string =>
  slices
    .filter(slice => slice.speaker === speaker && slice.at <= time)
    .map(slice => {
      const half = svg.fixed(Math.max(1, slice.height * 11), 1)
      return `M${across(slice.at)} ${trackAt(speaker)}m0-${half}v${Number(half) * 2}`
    })
    .join('')

/** One track per speaker: a hairline ahead of the playhead and the voice drawn behind it. */
function tracks(slices: readonly Slice[], time: number): VNode {
  return (
    <svg aria-hidden='true' class='tm-talk-lines' preserveAspectRatio='none' viewBox='0 0 1000 72'>
      {CHAPTERS.map(each => (
        <line
          class={['tm-talk-ahead', hueClass(each.speaker)]}
          key={each.n}
          x1={across(each.at) + 1.5}
          x2={across(each.end) - 1.5}
          y1={trackAt(each.speaker)}
          y2={trackAt(each.speaker)}
        />
      ))}
      {CHAPTERS.flatMap(each =>
        each.beats
          .slice(1)
          .filter(beat => beat.globalAt > time)
          .map(beat => (
            <line
              class={['tm-talk-ttick', hueClass(each.speaker)]}
              key={beat.globalAt}
              x1={across(beat.globalAt)}
              x2={across(beat.globalAt)}
              y1={trackAt(each.speaker) - 3}
              y2={trackAt(each.speaker) + 3}
            />
          ))
      )}
      {CHAPTERS.slice(1).map((next, index) => {
        const prev = CHAPTERS[index]!
        if (prev.speaker === next.speaker) return null
        const x = across(next.at)
        return (
          <line
            class='tm-talk-handoff'
            key={next.n}
            x1={x - 6}
            x2={x + 6}
            y1={trackAt(prev.speaker)}
            y2={trackAt(next.speaker)}
          />
        )
      })}
      {SPEAKERS.map(each => (
        <path class={['tm-talk-voiced', hueClass(each)]} d={bars(slices, each, time)} key={each} />
      ))}
    </svg>
  )
}

/** A clear button over a slide's stretch of its track, which plays that slide alone. */
function segment(
  each: Chapter,
  k: number,
  active: boolean,
  press: ReturnType<typeof useScrub>['pressBlock']
): VNode {
  return (
    <button
      aria-current={active ? 'true' : undefined}
      aria-label={`Slide ${numbered(each.n)}: ${each.slideName}, ${each.by}, ${clock(each.at)}. Play this slide only`}
      aria-pressed={active}
      class={[
        'tm-talk-tblock',
        hueClass(each.speaker),
        CHAPTERS[k + 1]?.speaker === each.speaker && 'tm-talk-block-pair'
      ]}
      key={each.n}
      onClick={event => {
        press(event, k)
      }}
      style={{
        '--tm-a': ratio(each.at / DURATION),
        '--tm-lane': SPEAKERS.indexOf(each.speaker),
        '--tm-d': ratio(each.seconds / DURATION)
      }}
      title={`Play slide ${numbered(each.n)} only · ${each.slideName} (${each.by})`}
      type='button'
    />
  )
}

function hoverTip(seconds: number | null): VNode | null {
  if (seconds === null) return null
  const pos = positionAtTime(seconds)
  return (
    <span aria-hidden='true' class='tm-talk-tghost' style={{ '--tm-a': ratio(pos.clamped / DURATION) }}>
      <span class='tm-talk-ttip'>
        <span class='tm-talk-ttip-tc'>{`${clock(pos.clamped)} · ${numbered(pos.chapter.n)}`}</span>
        <span class='tm-talk-ttip-name'>{pos.chapter.beats[pos.stop.beat]!.name}</span>
      </span>
    </span>
  )
}

function faces(speaker: Speaker, go: Playback['go']): VNode {
  return (
    <div aria-label='Speakers' class='tm-talk-faces' role='group'>
      {SPEAKERS.map(each => (
        <button
          aria-label={`Jump to ${PEOPLE[each].name}'s first slide`}
          aria-pressed={each === speaker}
          class='tm-talk-face'
          key={each}
          onClick={() => {
            go({ beat: 0, slide: CHAPTERS.findIndex(ch => ch.speaker === each) })
          }}
          type='button'
        >
          <SpeakerDot speaker={each} />
        </button>
      ))}
    </div>
  )
}

/** Each slide's number under the middle of its stretch. */
function slideIndex(current: number, go: Playback['go']): VNode {
  return (
    <div aria-label='Slide index' class='tm-talk-index' role='group'>
      {CHAPTERS.map((each, slide) => (
        <button
          aria-label={`Jump to slide ${numbered(each.n)}: ${each.slideName}`}
          aria-pressed={current === slide}
          class={['tm-talk-index-step', hueClass(each.speaker), slide % 3 !== 0 && 'tm-talk-index-minor']}
          key={each.n}
          onClick={() => {
            go({ beat: 0, slide })
          }}
          style={{ '--tm-a': ratio((each.at + each.seconds / 2) / DURATION) }}
          type='button'
        >
          <span>{numbered(each.n)}</span>
        </button>
      ))}
    </div>
  )
}

/** The speakers' faces, their three tracks, and the slide numbers on one time axis. */
export const VoiceTracks = defineComponent({
  name: 'VoiceTracks',
  props: {
    playback: { required: true, type: Object as PropType<Playback> },
    scrubbing: { required: true, type: Object as PropType<Ref<boolean>> }
  },
  setup(props) {
    const { playback, scrubbing } = props
    const scrub = useScrub('x', playback, scrubbing)
    const field     = shallowRef<HTMLElement>()
    const { width } = useElementSize(field)
    const levels    = shallowRef<Float32Array>()
    const count     = computed(() => Math.min(SLICES, Math.floor(width.value / PITCH) || SLICES))
    const slices    = computed(() => (levels.value ? slicesOf(count.value, levels.value) : []))
    onMounted(async () => {
      try {
        levels.value = await loudness(PER_SECOND, withBase(`/${FOLDER}/${FILE}`))
      } catch {
        // A recording that will not decode leaves the hairlines, and the player reports its own failure.
      }
    })
    return (): VNode => {
      const shown = playback.shown.value
      const instant = scrubbing.value || playback.playing.value
      const heard = playback.playing.value ? levels.value?.[Math.floor(playback.time.value * PER_SECOND)] : 0
      return (
        <div
          class={['tm-talk-tracks', instant && 'tm-talk-tracks-instant']}
          style={{ '--tm-level': ratio(Math.min(1, (heard ?? 0) * 5)) }}
        >
          {faces(CHAPTERS[shown.slide]!.speaker, playback.go)}
          <div
            aria-label='Three-speaker talk timeline'
            class='tm-talk-tfield'
            ref={field}
            {...scrub.listeners}
            role='group'
          >
            {tracks(slices.value, playback.time.value)}
            {playhead(playback)}
            {CHAPTERS.map((each, k) => segment(each, k, k === shown.slide, scrub.pressBlock))}
            {hoverTip(scrub.hoverTime.value)}
          </div>
          {slideIndex(shown.slide, playback.go)}
        </div>
      )
    }
  }
})
