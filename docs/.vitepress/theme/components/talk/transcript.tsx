import type { Ref, VNode } from 'vue'

import type { Stop }                                                from '../../../lib/shared/talk/recording.ts'
import { SpokenCaption }                                            from './captions.tsx'
import { IconClose, SpeakerDot }                                    from './icons.tsx'
import { CHAPTERS, type Chapter, DURATION, clock, hueClass, numbered } from './stops.ts'

function slideCard(ch: Chapter, chIdx: number, shown: Stop, onGo: (stop: Stop) => void): VNode {
  return (
    <div class={['tm-talk-tslide', hueClass(ch.speaker), chIdx === shown.slide && 'tm-talk-tslide-on']} key={ch.n}>
      <div class='tm-talk-tshead'>
        <span class='tm-talk-mono-num'>{numbered(ch.n)}</span>
        <span class='tm-talk-tsname'>{ch.slideName}</span>
        <SpeakerDot size='sm' speaker={ch.speaker} />
        <span class='tm-talk-mono'>{clock(ch.at)}</span>
      </div>
      <ol class='tm-talk-tbeats'>
        {ch.beats.map((one, bIdx) => {
          const isHere = chIdx === shown.slide && bIdx === shown.beat
          return (
            <li key={bIdx}>
              <button
                aria-current={isHere ? 'true' : undefined}
                class={['tm-talk-tbeat', isHere && 'tm-talk-tbeat-on']}
                onClick={() => { onGo({ beat: bIdx, slide: chIdx }) }}
                type='button'
              >
                <span class='tm-talk-tbtop'>
                  <span class='tm-talk-tbname'>{one.name}</span>
                  <span class='tm-talk-mono'>{clock(one.globalAt)}</span>
                </span>
                <SpokenCaption beat={one} cls='tm-talk-twords' focusKind={null} />
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Collapsible full-talk transcript sheet organized by slide and beat. */
export const TranscriptSheet = ({
  contentProps,
  onClose,
  onGo,
  open,
  sheetRef,
  shown
}: {
  contentProps : Record<string, unknown>
  onClose      : () => void
  onGo         : (stop: Stop) => void
  open         : boolean
  sheetRef     : Ref<HTMLElement | undefined>
  shown        : Stop
}): VNode => (
  <section {...contentProps} aria-label='Transcript' class='tm-talk-sheet' ref={sheetRef}>
    {open && (
      <>
        <div class='tm-talk-sheet-head'>
          <span class='tm-talk-mono'>{`TRANSCRIPT · ${CHAPTERS.length} · ${clock(DURATION)}`}</span>
          <button aria-label='Close transcript' class='tm-talk-ibtn' onClick={onClose} title='Close (T)' type='button'>
            <IconClose />
          </button>
        </div>
        <div class='tm-talk-sheet-grid'>
          {CHAPTERS.map((ch, chIdx) => slideCard(ch, chIdx, shown, onGo))}
        </div>
      </>
    )}
  </section>
)
