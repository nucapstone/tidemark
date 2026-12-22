import type { Collapsible } from '@tidemark/kit/controls'
import { withBase } from 'vitepress'
import { type Ref, type VNode, mergeProps, shallowRef, watch } from 'vue'

import { FOLDER, TRACKS } from '../../../lib/shared/talk/tracks.ts'
import { BeatCaption, type LinkedFact, cueOf } from './captions.tsx'
import * as icons from './icons.tsx'
import type { Playback } from './playback.ts'
import { ShareMoment } from './share.tsx'
import { CHAPTERS, DURATION, FILE, clock, numbered } from './stops.ts'

export { IconZoom } from './icons.tsx'
export { FactLeaders } from './leaders.tsx'
export { TranscriptSheet } from './transcript.tsx'

/** The most beats on any slide, so the stepper keeps one width on every slide. */
const MOST_BEATS = Math.max(...CHAPTERS.map(each => each.beats.length))

/** Moves across beats and slide boundaries via `playback.go`. */
export function stepBeat(playback: Playback, delta: -1 | 1): void {
  const { beat, slide } = playback.shown.value
  const cur = CHAPTERS[slide]!
  if (delta > 0) {
    if (beat + 1 < cur.beats.length) playback.go({ beat: beat + 1, slide })
    else if (slide + 1 < CHAPTERS.length) playback.go({ beat: 0, slide: slide + 1 })
  } else if (beat > 0) {
    playback.go({ beat: beat - 1, slide })
  } else if (slide > 0) {
    playback.go({ beat: CHAPTERS[slide - 1]!.beats.length - 1, slide: slide - 1 })
  }
}

/** Moves one slide backward or forward, landing on its opening beat. */
export function stepSlide(playback: Playback, delta: -1 | 1): void {
  const next = Math.max(0, Math.min(CHAPTERS.length - 1, playback.shown.value.slide + delta))
  if (next !== playback.shown.value.slide) playback.go({ beat: 0, slide: next })
}

/** Site audio element carrying the WebM recording and both WebVTT tracks. */
export const audioElement = (audio: Ref<HTMLAudioElement | undefined>): VNode => (
  <audio aria-label='The 2.0 talk' class='tm-talk-audio' preload='metadata' ref={audio}>
    <source src={withBase(`/${FOLDER}/${FILE}`)} type='audio/webm' />
    <track default kind='captions' label='English' src={withBase(`/${TRACKS.captions}`)} srclang='en' />
    <track kind='chapters' label='Slides' src={withBase(`/${TRACKS.chapters}`)} srclang='en' />
  </audio>
)

/** Clear the linked phrase only when the playhead changes beats. */
export function useLinkedFact(playback: Playback): Ref<LinkedFact | undefined> {
  const selected = shallowRef<LinkedFact>()
  watch(
    () => {
      const { beat, slide } = playback.shown.value
      return CHAPTERS[slide]!.beats[beat]!.globalAt
    },
    () => {
      selected.value = undefined
    }
  )
  return selected
}

/** Names the fact held on, over the words, with the button that lets it go. */
export function linkedFact(selected: Ref<LinkedFact | undefined>): VNode | null {
  const held = selected.value
  if (!held) return null
  const clear = (): void => {
    held.origin.focus()
    selected.value = undefined
  }
  return (
    <div class={['tm-talk-linked', `tm-talk-fk-${held.fact.kind}`]} role='status'>
      <span class='tm-talk-linked-tag'>
        <span aria-hidden='true' class='tm-talk-fdot' />
        <span>LINKED · {held.fact.label}</span>
      </span>
      <button class='tm-talk-zbtn' onClick={clear} type='button'>
        <span>CLEAR</span>
      </button>
    </div>
  )
}

/** The caption and its links belong to the current beat. */
export function captionFoot(playback: Playback, selected: Ref<LinkedFact | undefined>): VNode {
  const shown = playback.shown.value
  const now = CHAPTERS[shown.slide]!
  const beat = now.beats[shown.beat]!
  return (
    <BeatCaption
      beat={beat}
      chapter={now}
      facts={cueOf(now, shown.beat).facts}
      key={beat.globalAt}
      onPlayFrom={seconds => {
        playback.seek(seconds)
        if (!playback.playing.value) playback.togglePlay()
      }}
      onSeek={playback.seek}
      playing={playback.playing.value}
      selected={selected}
      spoken={playback.spoken.value}
      time={playback.time.value}
    />
  )
}

function playButton(playback: Playback): VNode {
  const playing = playback.playing.value
  const waiting = playback.waiting.value
  const time = playback.time.value
  return (
    <button
      aria-busy={waiting}
      aria-label={`${playing ? 'Pause' : 'Play'} ${clock(time)} / ${clock(DURATION)}`}
      aria-pressed={playing}
      class='tm-talk-play'
      onClick={playback.togglePlay}
      title={playing ? 'Pause (Space)' : 'Play (Space)'}
      type='button'
    >
      <icons.RadialPlayDial playing={playing} progress={time / DURATION} waiting={waiting} />
    </button>
  )
}

function beatArrow(playback: Playback, delta: -1 | 1): VNode {
  const { beat, slide } = playback.shown.value
  const last = slide === CHAPTERS.length - 1 && beat === CHAPTERS[slide]!.beats.length - 1
  return (
    <button
      aria-label={delta < 0 ? 'Previous beat' : 'Next beat'}
      class='tm-talk-ibtn tm-talk-ibtn-sm'
      disabled={delta < 0 ? slide === 0 && beat === 0 : last}
      onClick={() => {
        stepBeat(playback, delta)
      }}
      title={delta < 0 ? 'Previous beat (←)' : 'Next beat (→)'}
      type='button'
    >
      {delta < 0 ? <icons.IconPrev /> : <icons.IconNext />}
    </button>
  )
}

/** The time, and under it the beats of the slide being shown. */
function clockStack(playback: Playback): VNode {
  const shown = playback.shown.value
  return (
    <div class='tm-talk-clock' style={{ '--tm-beats': MOST_BEATS }}>
      <span class='tm-talk-time'>
        <span class='tm-talk-time-cur'>{clock(playback.time.value)}</span>
        <span class='tm-talk-time-sep'>/</span>
        <span class='tm-talk-time-tot'>{clock(DURATION)}</span>
      </span>
      <span class='tm-talk-mono tm-talk-beatno'>
        {`BEAT ${numbered(shown.beat + 1)} / ${numbered(CHAPTERS[shown.slide]!.beats.length)}`}
      </span>
      <div class='tm-talk-foot-beats'>
        {beatArrow(playback, -1)}
        <icons.BeatVernier onGo={playback.go} shown={shown} />
        {beatArrow(playback, 1)}
      </div>
    </div>
  )
}

/** Mute, copy link, and the transcript, in the row or behind More on a phone. */
export function talkTools(
  playback: Playback,
  audio: Ref<HTMLAudioElement | undefined>,
  fold: Collapsible,
  open: boolean
): VNode {
  const muted = playback.muted.value
  return (
    <div class='tm-talk-tools'>
      <button
        aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        aria-pressed={muted}
        class={['tm-talk-ibtn tm-talk-ibtn-sm', muted && 'tm-talk-ibtn-on']}
        onClick={playback.toggleMute}
        title={muted ? 'Unmute (M)' : 'Mute (M)'}
        type='button'
      >
        {muted ? <icons.IconMuted /> : <icons.IconVolume />}
      </button>
      <ShareMoment audio={audio} />
      <button
        {...mergeProps(fold.trigger, {
          'aria-label': open ? 'Close transcript' : 'Open transcript',
          class: ['tm-talk-tbtn tm-talk-bar-transcript', open && 'tm-talk-ibtn-on'],
          title: 'Transcript (T)',
          type: 'button'
        })}
      >
        <icons.IconTranscript />
        <span>TRANSCRIPT</span>
      </button>
    </div>
  )
}

/** The one row under the slide: play, the clock and its beats, the voices, then the buttons. */
export function controlRow(
  playback: Playback,
  voices: VNode,
  tools: VNode | null,
  more: { id: string; open: Ref<boolean> }
): VNode {
  return (
    <div aria-label='Player' class='tm-talk-bar' role='group'>
      {playButton(playback)}
      {clockStack(playback)}
      {voices}
      <div class='tm-talk-foot-actions'>
        {tools}
        <button
          aria-controls={more.id}
          aria-expanded={more.open.value}
          class={['tm-talk-tbtn tm-talk-bar-more', more.open.value && 'tm-talk-ibtn-on']}
          onClick={() => {
            more.open.value = !more.open.value
          }}
          type='button'
        >
          <span>MORE</span>
        </button>
      </div>
    </div>
  )
}

/** Every slide by name, with the buttons a phone's row has no room for. */
export function morePanel(
  playback: Playback,
  tools: VNode | null,
  more: { id: string; open: Ref<boolean> }
): VNode {
  const current = playback.shown.value.slide
  return (
    <div class='tm-talk-more' hidden={!more.open.value} id={more.id}>
      {tools}
      <ol aria-label='Slides' class='tm-talk-slides'>
        {CHAPTERS.map((each, slide) => (
          <li key={each.n}>
            <button
              aria-current={slide === current ? 'true' : undefined}
              onClick={() => {
                playback.go({ beat: 0, slide })
              }}
              type='button'
            >
              <span>{numbered(each.n)}</span>
              <span>{each.slideName}</span>
              <span class='tm-talk-slideby'>{each.by}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
