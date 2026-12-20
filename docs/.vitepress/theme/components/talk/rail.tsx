import * as svg from '@tidemark/kit/drawing'
import { type PropType, type Ref, type VNode, defineComponent } from 'vue'

import type { Stop } from '../../../lib/shared/talk/recording.ts'
import { SpeakerDot } from './icons.tsx'
import type { Playback } from './playback.ts'
import { useScrub } from './scrub.ts'
import {
  CHAPTERS,
  type Chapter,
  DURATION,
  PEOPLE,
  PORTRAITS,
  SPEAKERS,
  type Speaker,
  beatSpan,
  clock,
  hueClass,
  numbered,
  positionAtTime,
  ratio
} from './stops.ts'

const speakerLane = (speaker: Speaker): number => SPEAKERS.indexOf(speaker)

const GRADUATIONS = [0, 150, 300, 450, DURATION]

/** The playhead is a focusable slider beside the chapter buttons in the tab order. */
function playhead(playback: Playback, vertical: boolean): VNode {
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
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuemax={DURATION}
      aria-valuemin={0}
      aria-valuenow={Math.round(time * 1000) / 1000}
      aria-valuetext={`${clock(time)} of ${clock(DURATION)}`}
      class={vertical ? 'tm-talk-vnow' : 'tm-talk-tnow'}
      onKeydown={onKeydown}
      role='slider'
      style={{ '--tm-a': ratio(time / DURATION), '--tm-lane': speakerLane(speaker) }}
      tabindex={0}
    >
      <img alt='' class='tm-talk-medallion' height='24' src={PORTRAITS[speaker]} width='24' />
    </span>
  )
}

const laneCenter = (speaker: Speaker): number => 15 + 30 * speakerLane(speaker)

function passes(speaker: Speaker): VNode {
  return (
    <svg aria-hidden='true' class='tm-talk-passes' preserveAspectRatio='none' viewBox='0 0 90 500'>
      <path class='tm-talk-swaths' d='M0 42L90 220M90 115L0 295M0 255L90 435M90 310L0 490' />
      {SPEAKERS.map(sp => (
        <line
          class={['tm-talk-meridian', hueClass(sp), sp === speaker && 'tm-talk-meridian-on']}
          key={sp}
          x1={laneCenter(sp)}
          x2={laneCenter(sp)}
          y1='0'
          y2='500'
        />
      ))}
      {CHAPTERS.slice(1).map((next, index) => {
        const prev = CHAPTERS[index]!
        if (prev.speaker === next.speaker) return null
        const y = (next.at / DURATION) * 500
        return (
          <line
            class='tm-talk-handoff'
            key={next.n}
            x1={laneCenter(prev.speaker)}
            x2={laneCenter(next.speaker)}
            y1={svg.fixed(y - 7, 2)}
            y2={svg.fixed(y + 7, 2)}
          />
        )
      })}
    </svg>
  )
}

/** The marks span the recorded chapter, even when its button needs more room. */
function marks(each: Chapter, axis: 't' | 'v', current: number | undefined, elapsed: number): VNode {
  const prefix = `tm-talk-${axis}`
  const beat = current === undefined ? undefined : each.beats[current]
  return (
    <span aria-hidden='true' class={`${prefix}marks`}>
      {current !== undefined && <span class={`${prefix}elapsed`} style={{ '--tm-e': ratio(elapsed) }} />}
      {beat && (
        <span
          class={`${prefix}span`}
          style={{
            '--tm-s': ratio(beat.at / each.seconds),
            '--tm-w': ratio(beatSpan(each, beat.index) / each.seconds)
          }}
        />
      )}
      {each.beats.slice(1).map(one => (
        <span
          class={[`${prefix}tick`, one.index === current && `${prefix}tick-on`]}
          key={one.index}
          style={{ '--tm-t': ratio(one.at / each.seconds) }}
        />
      ))}
    </span>
  )
}

function railBlock(
  axis: 't' | 'v',
  each: Chapter,
  k: number,
  shown: Stop,
  time: number,
  press: ReturnType<typeof useScrub>['pressBlock']
): VNode {
  const active = k === shown.slide
  const elapsed = active ? Math.max(0, Math.min(1, (time - each.at) / each.seconds)) : 0
  return (
    <button
      aria-current={active ? 'true' : undefined}
      aria-label={`Slide ${numbered(each.n)}: ${each.slideName}, ${each.by}, ${clock(each.at)}. Play this slide only`}
      aria-pressed={active}
      class={[
        `tm-talk-${axis}block`,
        hueClass(each.speaker),
        CHAPTERS[k + 1]?.speaker === each.speaker && 'tm-talk-block-pair'
      ]}
      key={each.n}
      onClick={event => {
        press(event, k)
      }}
      style={{
        '--tm-a': ratio(each.at / DURATION),
        '--tm-lane': speakerLane(each.speaker),
        '--tm-d': ratio(each.seconds / DURATION)
      }}
      title={`Play slide ${numbered(each.n)} only · ${each.slideName} (${each.by})`}
      type='button'
    >
      {marks(each, axis, active ? shown.beat : undefined, elapsed)}
    </button>
  )
}

function hoverTip(seconds: number | null, ghostClass: string, tipClass: string): VNode | null {
  if (seconds === null) return null
  const pos = positionAtTime(seconds)
  return (
    <span aria-hidden='true' class={ghostClass} style={{ '--tm-a': ratio(pos.clamped / DURATION) }}>
      <span class={tipClass}>
        <span class='tm-talk-ttip-tc'>{`${clock(pos.clamped)} · ${numbered(pos.chapter.n)}`}</span>
        <span class='tm-talk-ttip-name'>{pos.chapter.beats[pos.stop.beat]!.name}</span>
      </span>
    </span>
  )
}

function heads(speaker: Speaker, go: Playback['go']): VNode {
  return (
    <div class='tm-talk-heads'>
      <span class='tm-talk-mono'>TIME</span>
      <div aria-label='Speakers' class='tm-talk-faces' role='group'>
        {SPEAKERS.map(sp => (
          <button
            aria-label={`Jump to ${PEOPLE[sp].name}'s first slide`}
            aria-pressed={sp === speaker}
            class='tm-talk-face'
            key={sp}
            onClick={() => {
              go({ beat: 0, slide: CHAPTERS.findIndex(ch => ch.speaker === sp) })
            }}
            type='button'
          >
            <SpeakerDot speaker={sp} />
          </button>
        ))}
      </div>
      <span aria-hidden='true' class='tm-talk-mono tm-talk-sl'>
        SL
      </span>
    </div>
  )
}

function slideIndex(vertical: boolean, current: number, go: Playback['go']): VNode {
  return (
    <div aria-label='Slide index' class='tm-talk-index' role='group'>
      {CHAPTERS.map((each, slide) => {
        if (!vertical && slide % 3 !== 0) return null
        const number = numbered(each.n)
        return (
          <button
            aria-label={`Jump to slide ${number}: ${each.slideName}`}
            aria-pressed={current === slide}
            class={['tm-talk-index-step', hueClass(each.speaker)]}
            key={each.n}
            onClick={() => {
              go({ beat: 0, slide })
            }}
            style={{ '--tm-a': ratio((each.at + each.seconds / 2) / DURATION) }}
            type='button'
          >
            <span>{number}</span>
          </button>
        )
      })}
    </div>
  )
}

/** The time scale, speaker tracks, and index use the same recording axis. */
export const SoundingStaff = defineComponent({
  name: 'SoundingStaff',
  props: {
    playback: { required: true, type: Object as PropType<Playback> },
    scrubbing: { required: true, type: Object as PropType<Ref<boolean>> },
    vertical: { required: true, type: Boolean }
  },
  setup(props) {
    const { playback, scrubbing, vertical } = props
    const axis = vertical ? 'v' : 't'
    const scrub = useScrub(vertical ? 'y' : 'x', playback, scrubbing)
    return (): VNode => {
      const shown = playback.shown.value
      const speaker = CHAPTERS[shown.slide]!.speaker
      const instant = scrubbing.value || playback.playing.value
      return (
        <aside
          aria-label='Sounding staff'
          class={['tm-talk-staff', vertical ? 'tm-talk-rail' : 'tm-talk-tape', instant && 'tm-talk-tape-instant']}
        >
          {heads(speaker, playback.go)}
          <div class='tm-talk-scale'>
            <div aria-hidden='true' class='tm-talk-graduations'>
              {GRADUATIONS.map(at => (
                <span class='tm-talk-mark' key={at} style={{ '--tm-a': ratio(at / DURATION) }}>
                  {clock(at)}
                </span>
              ))}
            </div>
            <div
              aria-label='Three-speaker talk timeline'
              class={`tm-talk-${axis}field`}
              {...scrub.listeners}
              role='group'
            >
              {playhead(playback, vertical)}
              {vertical && passes(speaker)}
              {CHAPTERS.map((each, k) => railBlock(axis, each, k, shown, playback.time.value, scrub.pressBlock))}
              {hoverTip(scrub.hoverTime.value, `tm-talk-${axis}ghost`, `tm-talk-${axis}tip`)}
            </div>
            {slideIndex(vertical, shown.slide, playback.go)}
          </div>
        </aside>
      )
    }
  }
})
