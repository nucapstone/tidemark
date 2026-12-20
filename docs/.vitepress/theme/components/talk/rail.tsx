import { type PropType, type Ref, type VNode, defineComponent } from 'vue'

import type { Stop }  from '../../../lib/shared/talk/recording.ts'
import { SpeakerDot } from './icons.tsx'
import type { Playback } from './playback.ts'
import { useScrub }   from './scrub.ts'
import {
  CHAPTERS,
  type Chapter,
  DURATION,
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

const RAIL_PROPS = {
  playback  : { required: true, type: Object as PropType<Playback> },
  scrubbing : { required: true, type: Object as PropType<Ref<boolean>> }
} as const

/** The playhead is a focusable slider beside the chapter buttons in the tab order. */
function playhead(playback: Playback, vertical: boolean): VNode {
  const time = playback.time.value
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const step = event.shiftKey ? 0.1 : 1
    const targets: Record<string, number> = {
      ArrowDown  : time - step,
      ArrowLeft  : time - step,
      ArrowRight : time + step,
      ArrowUp    : time + step,
      End        : DURATION,
      Home       : 0,
      PageDown   : time - 10,
      PageUp     : time + 10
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
      style={{ '--tm-a': ratio(time / DURATION) }}
      tabindex={0}
    />
  )
}

function tapeJoins(): (VNode | null)[] {
  return CHAPTERS.slice(0, -1).map((each, k) => {
    const nxt = CHAPTERS[k + 1]!
    if (nxt.speaker === each.speaker) return null
    const r1 = speakerLane(each.speaker)
    const r2 = speakerLane(nxt.speaker)
    return (
      <span
        aria-hidden='true'
        class='tm-talk-tjoin'
        key={each.n}
        style={{ '--tm-a': ratio(each.end / DURATION), '--tm-r1': String(Math.min(r1, r2)), '--tm-r2': String(Math.max(r1, r2)) }}
      />
    )
  })
}

function railJoins(): (VNode | null)[] {
  return CHAPTERS.slice(0, -1).map((each, k) => {
    const nxt = CHAPTERS[k + 1]!
    if (nxt.speaker === each.speaker) return null
    const c1 = speakerLane(each.speaker)
    const c2 = speakerLane(nxt.speaker)
    return (
      <span
        aria-hidden='true'
        class='tm-talk-vjoin'
        key={each.n}
        style={{ '--tm-a': ratio(each.end / DURATION), '--tm-c1': String(Math.min(c1, c2)), '--tm-c2': String(Math.max(c1, c2)) }}
      />
    )
  })
}

function tapeBlock(each: Chapter, k: number, shown: Stop, time: number, press: ReturnType<typeof useScrub>['pressBlock']): VNode {
  const active           = k === shown.slide
  const beat             = each.beats[shown.beat]
  const elapsed          = active ? Math.max(0, Math.min(1, (time - each.at) / each.seconds)) : 0
  const playheadLeftHalf = active && elapsed < 0.55
  return (
    <button
      aria-current={active ? 'true' : undefined}
      aria-label={`Slide ${numbered(each.n)}: ${each.slideName}, ${each.by}, ${clock(each.at)}. Play this slide only`}
      aria-pressed={active}
      class={['tm-talk-tblock', hueClass(each.speaker), CHAPTERS[k + 1]?.speaker === each.speaker && 'tm-talk-block-pair']}
      key={each.n}
      onClick={event => { press(event, k) }}
      style={{ '--tm-a': ratio(each.at / DURATION), '--tm-d': ratio(each.seconds / DURATION), '--tm-row': String(speakerLane(each.speaker)) }}
      title={`Play slide ${numbered(each.n)} only · ${each.slideName} (${each.by})`}
      type='button'
    >
      {active && <span aria-hidden='true' class='tm-talk-telapsed' style={{ '--tm-e': ratio(elapsed) }} />}
      {active && beat && (
        <span
          aria-hidden='true'
          class='tm-talk-tspan'
          style={{ '--tm-s': ratio(beat.at / each.seconds), '--tm-w': ratio(beatSpan(each, shown.beat) / each.seconds) }}
        />
      )}
      {each.beats.slice(1).map((one, idx) => (
        <span
          aria-hidden='true'
          class={['tm-talk-ttick', active && idx + 1 === shown.beat && 'tm-talk-ttick-on']}
          key={idx}
          style={{ '--tm-t': ratio(one.at / each.seconds) }}
        />
      ))}
      <span class={['tm-talk-tbn', playheadLeftHalf && 'tm-talk-tbn-end']}>{numbered(each.n)}</span>
    </button>
  )
}

function railBlock(each: Chapter, k: number, shown: Stop, time: number, press: ReturnType<typeof useScrub>['pressBlock']): VNode {
  const active          = k === shown.slide
  const beat            = each.beats[shown.beat]
  const elapsed         = active ? Math.max(0, Math.min(1, (time - each.at) / each.seconds)) : 0
  const playheadTopHalf = active && elapsed < 0.55
  return (
    <button
      aria-current={active ? 'true' : undefined}
      aria-label={`Slide ${numbered(each.n)}: ${each.slideName}, ${each.by}, ${clock(each.at)}. Play this slide only`}
      aria-pressed={active}
      class={['tm-talk-vblock', hueClass(each.speaker), CHAPTERS[k + 1]?.speaker === each.speaker && 'tm-talk-block-pair', playheadTopHalf && 'tm-talk-vblock-end']}
      key={each.n}
      onClick={event => { press(event, k) }}
      style={{ '--tm-a': ratio(each.at / DURATION), '--tm-col': String(speakerLane(each.speaker)), '--tm-d': ratio(each.seconds / DURATION) }}
      title={`Play slide ${numbered(each.n)} only · ${each.slideName} (${each.by})`}
      type='button'
    >
      {active && <span aria-hidden='true' class='tm-talk-velapsed' style={{ '--tm-e': ratio(elapsed) }} />}
      {active && beat && (
        <span
          aria-hidden='true'
          class='tm-talk-vspan'
          style={{ '--tm-s': ratio(beat.at / each.seconds), '--tm-w': ratio(beatSpan(each, shown.beat) / each.seconds) }}
        />
      )}
      {each.beats.slice(1).map((one, idx) => (
        <span
          aria-hidden='true'
          class={['tm-talk-vtick', active && idx + 1 === shown.beat && 'tm-talk-vtick-on']}
          key={idx}
          style={{ '--tm-t': ratio(one.at / each.seconds) }}
        />
      ))}
      <span class='tm-talk-vbn'>{numbered(each.n)}</span>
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

/** Ringed speaker portraits aligned over the three desktop timeline lanes. */
export const SpeakerHeads = ({ speaker }: { speaker: Speaker }): VNode => (
  <div aria-label='Speakers' class='tm-talk-vheads' role='group'>
    {SPEAKERS.map(sp => (
      <span class={['tm-talk-vhead', hueClass(sp), sp === speaker && 'tm-talk-vhead-on']} key={sp}>
        <SpeakerDot size='md' speaker={sp} />
      </span>
    ))}
  </div>
)

/** Horizontal 3-lane speaker time tape for phone and tablet (`< 1024px`). */
export const SlimTape = defineComponent({
  name  : 'TalkSlimTape',
  props : RAIL_PROPS,
  setup(props) {
    const { playback, scrubbing } = props
    const scrub = useScrub('x', playback, scrubbing)
    return (): VNode => {
      const shown   = playback.shown.value
      const time    = playback.time.value
      const now     = CHAPTERS[shown.slide]!
      const instant = scrubbing.value || playback.playing.value
      return (
        <div class={['tm-talk-tape', instant && 'tm-talk-tape-instant']}>
          <div aria-hidden='true' class='tm-talk-tavatars'>
            {SPEAKERS.map(sp => (
              <span class={['tm-talk-tavatar', hueClass(sp), sp === now.speaker && 'tm-talk-tavatar-on']} key={sp}>
                <SpeakerDot size='sm' speaker={sp} />
              </span>
            ))}
          </div>
          <div class='tm-talk-tscroll'>
            <div
              aria-label='Three-speaker talk timeline'
              class='tm-talk-tfield'
              {...scrub.listeners}
              role='group'
            >
              {playhead(playback, false)}
              {SPEAKERS.map((sp, row) => (
                <span aria-hidden='true' class={['tm-talk-tlane', hueClass(sp), sp === now.speaker && 'tm-talk-tlane-on']} key={sp} style={{ '--tm-row': String(row) }} />
              ))}
              {tapeJoins()}
              {CHAPTERS.map((each, k) => tapeBlock(each, k, shown, time, scrub.pressBlock))}
              {hoverTip(scrub.hoverTime.value, 'tm-talk-tghost', 'tm-talk-ttip')}
            </div>
          </div>
        </div>
      )
    }
  }
})

/** Vertical 3-lane speaker timeline rail for desktop (`>= 1024px`), flush with the 16:9 stage. */
export const VerticalRail = defineComponent({
  name  : 'TalkVerticalRail',
  props : RAIL_PROPS,
  setup(props) {
    const { playback, scrubbing } = props
    const scrub = useScrub('y', playback, scrubbing)
    return (): VNode => {
      const shown   = playback.shown.value
      const time    = playback.time.value
      const now     = CHAPTERS[shown.slide]!
      const instant = scrubbing.value || playback.playing.value
      return (
        <div class={['tm-talk-vrail', instant && 'tm-talk-tape-instant']}>
          <div
            aria-label='Vertical three-speaker timeline'
            class='tm-talk-vfield'
            {...scrub.listeners}
            role='group'
          >
            {playhead(playback, true)}
            {SPEAKERS.map((sp, col) => (
              <span aria-hidden='true' class={['tm-talk-vlane', hueClass(sp), sp === now.speaker && 'tm-talk-vlane-on']} key={sp} style={{ '--tm-col': String(col) }} />
            ))}
            {railJoins()}
            {CHAPTERS.map((each, k) => railBlock(each, k, shown, time, scrub.pressBlock))}
            {hoverTip(scrub.hoverTime.value, 'tm-talk-vghost', 'tm-talk-vtip')}
          </div>
        </div>
      )
    }
  }
})
