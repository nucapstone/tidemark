import type { Collapsible }           from '@tidemark/kit/controls'
import { withBase }                     from 'vitepress'
import { type Ref, type VNode, mergeProps } from 'vue'

import { FOLDER, TRACKS }                                         from '../../../lib/shared/talk/tracks.ts'
import { BeatCaption, cueOf }                                     from './captions.tsx'
import * as icons                                                 from './icons.tsx'
import type { Playback }                                          from './playback.ts'
import { SlimTape, SpeakerHeads, VerticalRail }                   from './rail.tsx'
import { ShareMoment }                                            from './share.tsx'
import { CHAPTERS, DURATION, FILE, PEOPLE, clock, hueClass, numbered } from './stops.ts'

export { TranscriptSheet } from './transcript.tsx'

/** Moves across beats and slide boundaries via `playback.go`. */
export function stepBeat(playback: Playback, delta: -1 | 1): void {
  const { beat, slide } = playback.shown.value
  const cur             = CHAPTERS[slide]!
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

/** Compact phone/tablet top transport bar and 3-lane horizontal tape. */
export function mobileBar(
  playback  : Playback,
  scrubbing : Ref<boolean>,
  open      : boolean,
  controls  : string | undefined,
  onToggle  : () => void
): VNode {
  const playing = playback.playing.value
  const muted   = playback.muted.value
  const seconds = playback.time.value
  return (
    <div class='tm-talk-mbar'>
      <div class='tm-talk-mbar-top'>
        <button aria-label={`${playing ? 'Pause' : 'Play'} ${clock(seconds)}`} aria-pressed={playing} class='tm-talk-play' onClick={playback.togglePlay} title={playing ? 'Pause (Space)' : 'Play (Space)'} type='button'>
          {playing ? <icons.IconPause /> : <icons.IconPlay />}
          <span>{clock(seconds)}</span>
          <span class='tm-talk-play-dur'>{`/ ${clock(DURATION)}`}</span>
        </button>
        <div class='tm-talk-mbar-actions'>
          <button aria-label={muted ? 'Unmute audio' : 'Mute audio'} aria-pressed={muted} class={['tm-talk-ibtn', muted && 'tm-talk-ibtn-on']} onClick={playback.toggleMute} title={muted ? 'Unmute (M)' : 'Mute (M)'} type='button'>
            {muted ? <icons.IconMuted /> : <icons.IconVolume />}
          </button>
          <button aria-controls={controls} aria-expanded={open} aria-label={open ? 'Close transcript' : 'Open transcript'} class={['tm-talk-tbtn', open && 'tm-talk-ibtn-on']} onClick={onToggle} title='Transcript (T)' type='button'>
            <icons.IconTranscript />
            <span>TRANSCRIPT</span>
          </button>
        </div>
      </div>
      <SlimTape playback={playback} scrubbing={scrubbing} />
    </div>
  )
}

/** Desktop instrument header row: speaker avatars over the rail and chapter readout over the stage. */
export function desktopDeckHead(playback: Playback): VNode[] {
  const shown = playback.shown.value
  const now   = CHAPTERS[shown.slide]!
  return [
    <SpeakerHeads key='heads' speaker={now.speaker} />,
    <div class='tm-talk-stage-head' key='stage-head'>
      <div class='tm-talk-stage-id'>
        <span class='tm-talk-counter'>{`${numbered(now.n)} / ${CHAPTERS.length}`}</span>
        <span class='tm-talk-sname'>{now.slideName}</span>
        <span class='tm-talk-sby'>
          <span aria-hidden='true' class='tm-talk-ndot' />
          <span>{PEOPLE[now.speaker].name}</span>
        </span>
      </div>
      <span class='tm-talk-mono'>{`BEAT ${shown.beat + 1} / ${now.beats.length}`}</span>
    </div>
  ]
}

/** Phone-only stage utility edge docking the chapter pill and labeled Zoom control beneath the slide. */
export function stageBar(playback: Playback, zoomed: Ref<boolean>): VNode {
  const now = CHAPTERS[playback.shown.value.slide]!
  return (
    <div class='tm-talk-stage-bar'>
      <span class='tm-talk-stage-id-sm'>
        <span class='tm-talk-counter'>{`${numbered(now.n)} / ${CHAPTERS.length}`}</span>
        <span class='tm-talk-stage-label'>{now.slideName}</span>
      </span>
      <button
        aria-label='Zoom slide'
        aria-pressed={zoomed.value}
        class={['tm-talk-zbtn tm-talk-zoom', zoomed.value && 'tm-talk-ibtn-on']}
        onClick={() => { zoomed.value = !zoomed.value }}
        title={zoomed.value ? 'Fit slide' : 'Zoom slide'}
        type='button'
      >
        <icons.IconZoom zoomed={zoomed.value} />
        <span>ZOOM</span>
      </button>
    </div>
  )
}

/** Desktop left vertical 3-lane speaker rail, flush with the 16:9 stage. */
export function desktopRail(
  playback  : Playback,
  scrubbing : Ref<boolean>
): VNode {
  return (
    <aside aria-label='Vertical three-speaker timeline' class='tm-talk-rail'>
      <VerticalRail playback={playback} scrubbing={scrubbing} />
    </aside>
  )
}

function footTransport(playback: Playback): VNode {
  const playing = playback.playing.value
  const muted   = playback.muted.value
  return (
    <div class='tm-talk-bar-transport'>
      <button aria-label={playing ? 'Pause (Space)' : 'Play (Space)'} aria-pressed={playing} class='tm-talk-play-sq' onClick={playback.togglePlay} title={playing ? 'Pause (Space)' : 'Play (Space)'} type='button'>
        {playing ? <icons.IconPause /> : <icons.IconPlay />}
      </button>
      <span class='tm-talk-time'>
        <span class='tm-talk-time-cur'>{clock(playback.time.value)}</span>
        <span class='tm-talk-time-sep'>/</span>
        <span class='tm-talk-time-tot'>{clock(DURATION)}</span>
      </span>
      <button aria-label={muted ? 'Unmute audio' : 'Mute audio'} aria-pressed={muted} class={['tm-talk-ibtn tm-talk-ibtn-sm', muted && 'tm-talk-ibtn-on']} onClick={playback.toggleMute} title={muted ? 'Unmute (M)' : 'Mute (M)'} type='button'>
        {muted ? <icons.IconMuted /> : <icons.IconVolume />}
      </button>
    </div>
  )
}

function footActions(
  playback : Playback,
  audio    : Ref<HTMLAudioElement | undefined>,
  fold     : Collapsible,
  open     : boolean
): VNode {
  const slide = playback.shown.value.slide
  const next  = CHAPTERS[slide + 1]
  return (
    <div class='tm-talk-foot-actions'>
      {next && (
        <button aria-label={`Next slide ${numbered(next.n)}: ${next.slideName}`} class={['tm-talk-next-chip', hueClass(next.speaker)]} onClick={() => { playback.go({ beat: 0, slide: slide + 1 }) }} title={`${numbered(next.n)} · ${next.slideName}`} type='button'>
          <span aria-hidden='true' class='tm-talk-ndot' />
          <span class='tm-talk-mono-num'>{numbered(next.n)}</span>
          <span aria-hidden='true' class='tm-talk-narr tm-talk-narr-v'>↓</span>
          <span aria-hidden='true' class='tm-talk-narr tm-talk-narr-h'>→</span>
        </button>
      )}
      <button {...mergeProps(fold.trigger, { 'aria-label': open ? 'Close transcript' : 'Open transcript', class: ['tm-talk-tbtn tm-talk-bar-transcript', open && 'tm-talk-ibtn-on'], title: 'Transcript (T)', type: 'button' })}>
        <icons.IconTranscript />
        <span>TRANSCRIPT</span>
      </button>
      <ShareMoment audio={audio} />
    </div>
  )
}

/** Unified transport bar, beat navigation, annotated caption, and fact tokens. */
export function captionFoot(
  playback : Playback,
  audio    : Ref<HTMLAudioElement | undefined>,
  fold     : Collapsible,
  open     : boolean
): VNode {
  const shown = playback.shown.value
  const now   = CHAPTERS[shown.slide]!
  const beat  = now.beats[shown.beat]!
  return (
    <article class='tm-talk-foot'>
      <div class='tm-talk-bar'>
        {footTransport(playback)}
        <div class='tm-talk-foot-id'>
          <icons.SpeakerDot size='md' speaker={now.speaker} />
          <span class='tm-talk-bname'>{beat.name}</span>
        </div>
        <div class='tm-talk-foot-beats'>
          <button aria-label='Previous beat' class='tm-talk-ibtn tm-talk-ibtn-sm' disabled={shown.slide === 0 && shown.beat === 0} onClick={() => { stepBeat(playback, -1) }} title='Previous beat (←)' type='button'>
            <icons.IconPrev />
          </button>
          <icons.BeatDots onGo={playback.go} shown={shown} />
          <button aria-label='Next beat' class='tm-talk-ibtn tm-talk-ibtn-sm' disabled={shown.slide === CHAPTERS.length - 1 && shown.beat === now.beats.length - 1} onClick={() => { stepBeat(playback, 1) }} title='Next beat (→)' type='button'>
            <icons.IconNext />
          </button>
        </div>
        {footActions(playback, audio, fold, open)}
      </div>
      <BeatCaption
        beat={beat}
        facts={cueOf(now, shown.beat).facts}
        key={beat.globalAt}
        onSeek={playback.seek}
        playing={playback.playing.value}
        spoken={playback.spoken.value}
      />
    </article>
  )
}
