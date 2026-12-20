import type { Ref, VNode } from 'vue'

import { IconClose, SpeakerDot }                                     from './icons.tsx'
import { CHAPTERS, type Chapter, DURATION, clock, hueClass, numbered } from './stops.ts'

function slideCard(ch: Chapter, current: boolean, spoken: number, seek: (seconds: number) => void): VNode {
  return (
    <div class={['tm-talk-tslide', hueClass(ch.speaker), current && 'tm-talk-tslide-on']} key={ch.n}>
      <div class='tm-talk-tshead'>
        <span class='tm-talk-mono-num'>{numbered(ch.n)}</span>
        <span class='tm-talk-tsname'>{ch.slideName}</span>
        <SpeakerDot size='sm' speaker={ch.speaker} />
        <span class='tm-talk-mono'>{clock(ch.at)}</span>
      </div>
      <ol class='tm-talk-tbeats'>
        {ch.lines.map(line => (
          <li key={line.index}>
            <button
              aria-current={spoken === line.index ? 'true' : undefined}
              class='tm-talk-tbeat'
              onClick={() => { seek(line.at) }}
              type='button'
            >
              <span aria-hidden='true' class='tm-talk-mono'>{clock(line.at)}</span>
              <span class='tm-talk-twords'>{line.words}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}

// Rebuild the line buttons only when the active slide or spoken line changes.
const TranscriptGrid = ({ onSeek, slide, spoken }: {
  onSeek : (seconds: number) => void
  slide  : number
  spoken : number
}): VNode => (
  <div class='tm-talk-sheet-grid'>
    {CHAPTERS.map((ch, index) => slideCard(ch, index === slide, spoken, onSeek))}
  </div>
)

/** One button per timed line, independent of the slide's visual beat boundaries. */
export const TranscriptSheet = ({
  contentProps,
  onClose,
  onSeek,
  open,
  sheetRef,
  slide,
  spoken
}: {
  contentProps : Record<string, unknown>
  onClose      : () => void
  onSeek       : (seconds: number) => void
  open         : boolean
  sheetRef     : Ref<HTMLElement | undefined>
  slide        : number
  spoken       : number
}): VNode => (
  <section {...contentProps} aria-label='Transcript' class='tm-talk-sheet' hidden={!open} ref={sheetRef}>
    {open && (
      <>
        <div class='tm-talk-sheet-head'>
          <span class='tm-talk-mono'>{`TRANSCRIPT · ${CHAPTERS.length} SLIDES · ${clock(DURATION)}`}</span>
          <button aria-label='Close transcript' class='tm-talk-tbtn' onClick={onClose} title='Close (T)' type='button'>
            <IconClose />
            <span>CLOSE</span>
          </button>
        </div>
        <TranscriptGrid onSeek={onSeek} slide={slide} spoken={spoken} />
      </>
    )}
  </section>
)
