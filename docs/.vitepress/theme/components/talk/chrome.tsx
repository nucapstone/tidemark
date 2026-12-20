import type { Collapsible }           from '@tidemark/kit/controls'
import { withBase }                     from 'vitepress'
import { type Ref, type VNode, mergeProps } from 'vue'

import { FOLDER, TRACKS }                           from '../../../lib/shared/talk/tracks.ts'
import { FactTokens, type SemanticKind, SpokenCaption, cueOf } from './captions.tsx'
import * as icons                                   from './icons.tsx'
import type { Playback }                            from './playback.ts'
import { SlimTape, VerticalRail }                   from './rail.tsx'
import { ShareMoment }                              from './share.tsx'
import { CHAPTERS, FILE, clock, hueClass, numbered } from './stops.ts'

export { TranscriptSheet } from './transcript.tsx'
export type { SemanticKind }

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
  onToggle  : (event: MouseEvent) => void
): VNode {
  const shown   = playback.shown.value
  const now     = CHAPTERS[shown.slide]!
  const playing = playback.playing.value
  const muted   = playback.muted.value
  const seconds = playback.time.value
  return (
    <div class='tm-talk-mbar'>
      <div class='tm-talk-mbar-top'>
        <button aria-label={`${playing ? 'Pause' : 'Play'} ${clock(seconds)}`} aria-pressed={playing} class='tm-talk-play' onClick={playback.togglePlay} title={playing ? 'Pause (Space)' : 'Play (Space)'} type='button'>
          {playing ? <icons.IconPause /> : <icons.IconPlay />}
          <span>{clock(seconds)}</span>
        </button>
        <span class='tm-talk-mono-num'>{`${numbered(now.n)}/${CHAPTERS.length}`}</span>
        <div class='tm-talk-mbar-actions'>
          <button aria-label={muted ? 'Unmute audio' : 'Mute audio'} aria-pressed={muted} class={['tm-talk-ibtn', muted && 'tm-talk-ibtn-on']} onClick={playback.toggleMute} title={muted ? 'Unmute (M)' : 'Mute (M)'} type='button'>
            {muted ? <icons.IconMuted /> : <icons.IconVolume />}
          </button>
          <button aria-controls={controls} aria-expanded={open} aria-label={open ? 'Close transcript' : 'Open transcript'} class={['tm-talk-ibtn', open && 'tm-talk-ibtn-on']} onClick={onToggle} title='Transcript (T)' type='button'>
            <icons.IconTranscript />
          </button>
        </div>
      </div>
      <SlimTape onGo={playback.go} onPause={playback.pause} onPreviewSeek={playback.previewSeek} onSeek={playback.seek} playing={playing} scrubbing={scrubbing} shown={shown} time={seconds} />
    </div>
  )
}

/** Desktop left vertical 3-lane speaker rail and play/mute/transcript foot. */
export function desktopRail(
  playback  : Playback,
  scrubbing : Ref<boolean>,
  fold      : Collapsible,
  open      : boolean,
  noteOpen  : (event: MouseEvent) => void
): VNode {
  const playing = playback.playing.value
  const muted   = playback.muted.value
  const seconds = playback.time.value
  return (
    <aside aria-label='Vertical three-speaker timeline' class='tm-talk-rail'>
      <VerticalRail onGo={playback.go} onPause={playback.pause} onPreviewSeek={playback.previewSeek} onSeek={playback.seek} playing={playing} scrubbing={scrubbing} shown={playback.shown.value} time={seconds} />
      <div class='tm-talk-rail-foot'>
        <button aria-label={playing ? 'Pause (Space)' : 'Play (Space)'} aria-pressed={playing} class='tm-talk-play-sq' onClick={playback.togglePlay} title={playing ? 'Pause (Space)' : 'Play (Space)'} type='button'>
          {playing ? <icons.IconPause /> : <icons.IconPlay />}
        </button>
        <span class='tm-talk-mono'>{clock(seconds)}</span>
        <div class='tm-talk-rail-icons'>
          <button aria-label={muted ? 'Unmute audio' : 'Mute audio'} aria-pressed={muted} class={['tm-talk-ibtn tm-talk-ibtn-sm', muted && 'tm-talk-ibtn-on']} onClick={playback.toggleMute} title={muted ? 'Unmute (M)' : 'Mute (M)'} type='button'>
            {muted ? <icons.IconMuted /> : <icons.IconVolume />}
          </button>
          <button {...mergeProps(fold.trigger, { 'aria-label': open ? 'Close transcript' : 'Open transcript', class: ['tm-talk-ibtn tm-talk-ibtn-sm', open && 'tm-talk-ibtn-on'], onClick: noteOpen, title: 'Transcript (T)', type: 'button' })}>
            <icons.IconTranscript />
          </button>
        </div>
      </div>
    </aside>
  )
}

/** Caption strip beneath the wide stage: beat navigation, annotated line, and fact tokens. */
export function captionFoot(
  playback    : Playback,
  audio       : Ref<HTMLAudioElement | undefined>,
  focusKind   : SemanticKind | null,
  toggleFocus : (kind: SemanticKind) => void
): VNode {
  const shown = playback.shown.value
  const now   = CHAPTERS[shown.slide]!
  const beat  = now.beats[shown.beat]!
  const next  = CHAPTERS[shown.slide + 1]
  return (
    <article class='tm-talk-foot'>
      <div class='tm-talk-foot-top'>
        <div class='tm-talk-foot-id'>
          <icons.SpeakerDot size='md' speaker={now.speaker} />
          <span class='tm-talk-bname'>{beat.name}</span>
        </div>
        <div class='tm-talk-foot-nav'>
          <button aria-label='Previous beat' class='tm-talk-ibtn tm-talk-ibtn-sm' disabled={shown.slide === 0 && shown.beat === 0} onClick={() => { stepBeat(playback, -1) }} title='Previous beat (←)' type='button'>
            <icons.IconPrev />
          </button>
          <icons.BeatDots onGo={playback.go} shown={shown} />
          <button aria-label='Next beat' class='tm-talk-ibtn tm-talk-ibtn-sm' disabled={shown.slide === CHAPTERS.length - 1 && shown.beat === now.beats.length - 1} onClick={() => { stepBeat(playback, 1) }} title='Next beat (→)' type='button'>
            <icons.IconNext />
          </button>
          {next && (
            <button aria-label={`Next slide ${numbered(next.n)}: ${next.slideName}`} class={['tm-talk-next-chip', hueClass(next.speaker)]} onClick={() => { playback.go({ beat: 0, slide: shown.slide + 1 }) }} title={`${numbered(next.n)} · ${next.slideName}`} type='button'>
              <span aria-hidden='true' class='tm-talk-ndot' />
              <span class='tm-talk-mono-num'>{numbered(next.n)}</span>
              <span aria-hidden='true' class='tm-talk-narr'>→</span>
            </button>
          )}
          <ShareMoment audio={audio} />
        </div>
      </div>
      <div aria-live={playback.playing.value ? 'off' : 'polite'}>
        <SpokenCaption beat={beat} cls='tm-talk-caption' focusKind={focusKind} />
      </div>
      <FactTokens facts={cueOf(now, shown.beat).facts} focusKind={focusKind} onToggleFocus={toggleFocus} />
    </article>
  )
}
