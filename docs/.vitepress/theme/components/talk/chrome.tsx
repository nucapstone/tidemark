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
export { TranscriptSheet } from './transcript.tsx'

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

/** Each part spans the corresponding chapters of the presentation. */
export function plateHeader(playback: Playback, selected: Ref<LinkedFact | undefined>): VNode {
  const { beat, slide } = playback.shown.value
  const now = CHAPTERS[slide]!
  const part = slide < 4 ? 'I · THE QUESTION' : slide < 8 ? 'II · THE METHOD' : 'III · THE FINDINGS'
  const clear = (): void => {
    selected.value?.origin.focus()
    selected.value = undefined
  }
  return (
    <div class='tm-talk-stage-head'>
      <span class='tm-talk-counter'>{`PLATE ${numbered(now.n)} / ${CHAPTERS.length} · PART ${part}`}</span>
      {selected.value && (
        <div class={['tm-talk-linked', `tm-talk-fk-${selected.value.fact.kind}`]} role='status'>
          <span class='tm-talk-linked-tag'>
            <span aria-hidden='true' class='tm-talk-fdot' />
            <span>LINKED · {selected.value.fact.label}</span>
          </span>
          <button class='tm-talk-zbtn' onClick={clear} type='button'>
            <span>CLEAR</span>
          </button>
        </div>
      )}
      <span class='tm-talk-mono'>{`BEAT ${numbered(beat + 1)} / ${numbered(now.beats.length)}`}</span>
    </div>
  )
}

function footTransport(playback: Playback): VNode {
  const playing = playback.playing.value
  const waiting = playback.waiting.value
  const muted = playback.muted.value
  const time = playback.time.value
  const label = `${playing ? 'Pause' : 'Play'} ${clock(time)} / ${clock(DURATION)}`
  return (
    <div class='tm-talk-bar-transport'>
      <button
        aria-busy={waiting}
        aria-label={label}
        aria-pressed={playing}
        class='tm-talk-play'
        onClick={playback.togglePlay}
        title={playing ? 'Pause (Space)' : 'Play (Space)'}
        type='button'
      >
        <icons.RadialPlayDial playing={playing} progress={time / DURATION} waiting={waiting} />
      </button>
      <span class='tm-talk-time'>
        <span class='tm-talk-time-cur'>{clock(time)}</span>
        <span class='tm-talk-time-sep'>/</span>
        <span class='tm-talk-time-tot'>{clock(DURATION)}</span>
      </span>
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
    </div>
  )
}

function slideButton(playback: Playback, delta: -1 | 1): VNode {
  const slide = playback.shown.value.slide
  const target = CHAPTERS[slide + delta]
  const prev = delta < 0
  const number = numbered(target?.n ?? slide + 1)
  const label = `${prev ? 'Previous' : 'Next'} slide ${number}: ${target?.slideName ?? 'Unavailable'}`
  return (
    <button
      aria-label={label}
      class='tm-talk-step'
      disabled={!target}
      onClick={() => {
        stepSlide(playback, delta)
      }}
      title={label}
      type='button'
    >
      {prev && <icons.IconPrev />}
      <span>{number}</span>
      {!prev && <icons.IconNext />}
    </button>
  )
}

function footActions(
  playback: Playback,
  audio: Ref<HTMLAudioElement | undefined>,
  fold: Collapsible,
  open: boolean
): VNode {
  return (
    <div class='tm-talk-foot-actions'>
      <div aria-label='Slide navigation' class='tm-talk-steps' role='group'>
        {slideButton(playback, -1)}
        <span aria-hidden='true' class='tm-talk-steps-sep' />
        {slideButton(playback, 1)}
      </div>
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
      <ShareMoment audio={audio} />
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

/** Keep playback and navigation above the variable-height readout. */
export function transportBar(
  playback: Playback,
  audio: Ref<HTMLAudioElement | undefined>,
  fold: Collapsible,
  open: boolean
): VNode {
  const shown = playback.shown.value
  const now = CHAPTERS[shown.slide]!
  return (
    <div class='tm-talk-bar'>
      {footTransport(playback)}
      <div class='tm-talk-foot-beats'>
        <button
          aria-label='Previous beat'
          class='tm-talk-ibtn tm-talk-ibtn-sm'
          disabled={shown.slide === 0 && shown.beat === 0}
          onClick={() => {
            stepBeat(playback, -1)
          }}
          title='Previous beat (←)'
          type='button'
        >
          <icons.IconPrev />
        </button>
        <icons.BeatVernier onGo={playback.go} shown={shown} />
        <button
          aria-label='Next beat'
          class='tm-talk-ibtn tm-talk-ibtn-sm'
          disabled={shown.slide === CHAPTERS.length - 1 && shown.beat === now.beats.length - 1}
          onClick={() => {
            stepBeat(playback, 1)
          }}
          title='Next beat (→)'
          type='button'
        >
          <icons.IconNext />
        </button>
      </div>
      {footActions(playback, audio, fold, open)}
    </div>
  )
}
