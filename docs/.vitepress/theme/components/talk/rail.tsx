import { type PropType, type Ref, type VNode, defineComponent } from 'vue'

import type { Stop }  from '../../../lib/shared/talk/recording.ts'
import { SpeakerDot } from './icons.tsx'
import { useScrub }   from './scrub.ts'
import {
  CHAPTERS,
  type Chapter,
  DURATION,
  PEOPLE,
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
  onGo          : { required: true, type: Function as PropType<(stop: Stop) => void> },
  onPause       : { required: true, type: Function as PropType<() => void> },
  onPreviewSeek : { required: true, type: Function as PropType<(seconds: number) => void> },
  onSeek        : { required: true, type: Function as PropType<(seconds: number) => void> },
  playing       : { required: true, type: Boolean },
  scrubbing     : { required: true, type: Object as PropType<Ref<boolean>> },
  shown         : { required: true, type: Object as PropType<Stop> },
  time          : { required: true, type: Number }
} as const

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

function tapeBlock(each: Chapter, k: number, shown: Stop, time: number, press: (slide: number) => void): VNode {
  const active           = k === shown.slide
  const beat             = each.beats[shown.beat]
  const playheadLeftHalf = active && (time - each.at) / each.seconds < 0.55
  return (
    <button
      aria-current={active ? 'true' : undefined}
      aria-label={`Slide ${numbered(each.n)}: ${each.slideName}, ${each.by}, ${clock(each.at)}`}
      aria-pressed={active}
      class={['tm-talk-tblock', hueClass(each.speaker)]}
      key={each.n}
      onClick={() => { press(k) }}
      style={{ '--tm-a': ratio(each.at / DURATION), '--tm-d': ratio(each.seconds / DURATION), '--tm-row': String(speakerLane(each.speaker)) }}
      title={`${numbered(each.n)} · ${each.slideName} (${each.by})`}
      type='button'
    >
      {active && beat && (
        <span
          aria-hidden='true'
          class='tm-talk-tspan'
          style={{ '--tm-s': ratio(beat.at / each.seconds), '--tm-w': ratio(beatSpan(each, shown.beat) / each.seconds) }}
        />
      )}
      {each.beats.slice(1).map((one, idx) => (
        <span aria-hidden='true' class='tm-talk-ttick' key={idx} style={{ '--tm-t': ratio(one.at / each.seconds) }} />
      ))}
      <span class={['tm-talk-tbn', playheadLeftHalf && 'tm-talk-tbn-end']}>{numbered(each.n)}</span>
    </button>
  )
}

function railBlock(each: Chapter, k: number, shown: Stop, time: number, press: (slide: number) => void): VNode {
  const active          = k === shown.slide
  const beat            = each.beats[shown.beat]
  const playheadTopHalf = active && (time - each.at) / each.seconds < 0.55
  return (
    <button
      aria-current={active ? 'true' : undefined}
      aria-label={`Slide ${numbered(each.n)}: ${each.slideName}, ${each.by}, ${clock(each.at)}`}
      aria-pressed={active}
      class={['tm-talk-vblock', hueClass(each.speaker), playheadTopHalf && 'tm-talk-vblock-end']}
      key={each.n}
      onClick={() => { press(k) }}
      style={{ '--tm-a': ratio(each.at / DURATION), '--tm-col': String(speakerLane(each.speaker)), '--tm-d': ratio(each.seconds / DURATION) }}
      title={`${numbered(each.n)} · ${each.slideName} (${each.by})`}
      type='button'
    >
      {active && beat && (
        <span
          aria-hidden='true'
          class='tm-talk-vspan'
          style={{ '--tm-s': ratio(beat.at / each.seconds), '--tm-w': ratio(beatSpan(each, shown.beat) / each.seconds) }}
        />
      )}
      {each.beats.slice(1).map((one, idx) => (
        <span aria-hidden='true' class='tm-talk-vtick' key={idx} style={{ '--tm-t': ratio(one.at / each.seconds) }} />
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

/** Horizontal 3-lane speaker time tape for phone and tablet (`< 1024px`). */
export const SlimTape = defineComponent({
  name  : 'TalkSlimTape',
  props : RAIL_PROPS,
  setup(props) {
    const scrub = useScrub({
      axis          : 'x',
      blockSelector : 'button.tm-talk-tblock',
      onGo          : stop => { props.onGo(stop) },
      onPause       : () => { props.onPause() },
      onPreviewSeek : seconds => { props.onPreviewSeek(seconds) },
      onSeek        : seconds => { props.onSeek(seconds) },
      scrubbing     : props.scrubbing,
      time          : () => props.time
    })
    return (): VNode => {
      const now     = CHAPTERS[props.shown.slide]!
      const instant = props.scrubbing.value || props.playing
      return (
        <div class={['tm-talk-tape', instant && 'tm-talk-tape-instant']}>
          <div aria-hidden='true' class='tm-talk-tdots'>
            {SPEAKERS.map(sp => (
              <span class={['tm-talk-tdot', hueClass(sp), sp === now.speaker && 'tm-talk-tdot-on']} key={sp} title={PEOPLE[sp].name} />
            ))}
          </div>
          <div class='tm-talk-tscroll'>
            <div
              aria-label='Three-speaker talk timeline'
              class='tm-talk-tfield'
              onPointercancel={scrub.onPointerUp}
              onPointerdown={scrub.onPointerDown}
              onPointerleave={scrub.onPointerLeave}
              onPointermove={scrub.onPointerMove}
              onPointerup={scrub.onPointerUp}
              ref={scrub.fieldRef}
              role='group'
            >
              {SPEAKERS.map((sp, row) => (
                <span aria-hidden='true' class={['tm-talk-tlane', hueClass(sp), sp === now.speaker && 'tm-talk-tlane-on']} key={sp} style={{ '--tm-row': String(row) }} />
              ))}
              {tapeJoins()}
              {CHAPTERS.map((each, k) => tapeBlock(each, k, props.shown, props.time, scrub.pressBlock))}
              {hoverTip(scrub.hoverTime.value, 'tm-talk-tghost', 'tm-talk-ttip')}
              <span aria-hidden='true' class='tm-talk-tnow' style={{ '--tm-a': ratio(props.time / DURATION) }} />
            </div>
          </div>
        </div>
      )
    }
  }
})

/** Vertical 3-lane speaker timeline rail for desktop (`>= 1024px`). */
export const VerticalRail = defineComponent({
  name  : 'TalkVerticalRail',
  props : RAIL_PROPS,
  setup(props) {
    const scrub = useScrub({
      axis          : 'y',
      blockSelector : 'button.tm-talk-vblock',
      onGo          : stop => { props.onGo(stop) },
      onPause       : () => { props.onPause() },
      onPreviewSeek : seconds => { props.onPreviewSeek(seconds) },
      onSeek        : seconds => { props.onSeek(seconds) },
      scrubbing     : props.scrubbing,
      time          : () => props.time
    })
    return (): VNode => {
      const now     = CHAPTERS[props.shown.slide]!
      const instant = props.scrubbing.value || props.playing
      return (
        <div class={['tm-talk-vrail', instant && 'tm-talk-tape-instant']}>
          <div aria-label='Speakers' class='tm-talk-vheads'>
            {SPEAKERS.map(sp => (
              <span class={['tm-talk-vhead', hueClass(sp), sp === now.speaker && 'tm-talk-vhead-on']} key={sp}>
                <SpeakerDot size='md' speaker={sp} />
              </span>
            ))}
          </div>
          <div
            aria-label='Vertical three-speaker timeline'
            class='tm-talk-vfield'
            onPointercancel={scrub.onPointerUp}
            onPointerdown={scrub.onPointerDown}
            onPointerleave={scrub.onPointerLeave}
            onPointermove={scrub.onPointerMove}
            onPointerup={scrub.onPointerUp}
            ref={scrub.fieldRef}
            role='group'
          >
            {SPEAKERS.map((sp, col) => (
              <span aria-hidden='true' class={['tm-talk-vlane', hueClass(sp), sp === now.speaker && 'tm-talk-vlane-on']} key={sp} style={{ '--tm-col': String(col) }} />
            ))}
            {railJoins()}
            {CHAPTERS.map((each, k) => railBlock(each, k, props.shown, props.time, scrub.pressBlock))}
            {hoverTip(scrub.hoverTime.value, 'tm-talk-vghost', 'tm-talk-vtip')}
            <span aria-hidden='true' class='tm-talk-vnow' style={{ '--tm-a': ratio(props.time / DURATION) }} />
          </div>
        </div>
      )
    }
  }
})
