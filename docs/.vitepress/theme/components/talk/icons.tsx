import * as svg from '@tidemark/kit/drawing'
import type { VNode } from 'vue'

import * as loop from '../../../../classroom/presentations/beats/loop.ts'
import type { Stop } from '../../../lib/shared/talk/recording/recording.ts'
import { CHAPTERS, PEOPLE, PORTRAITS, type Speaker, clock, hueClass, numbered } from './stops.ts'

/** The quarter ring turning while the recording is awaited, held still where motion is paused. */
const waitingRing = (): VNode => (
  <circle
    class='tm-talk-dial-wait'
    cx='18'
    cy='18'
    pathLength='1'
    r='10.5'
    stroke='currentColor'
    stroke-dasharray='0.25 0.75'
    stroke-linecap='round'
    stroke-width='1.6'
  >
    {!loop.paused() && (
      <animateTransform
        attributeName='transform'
        dur='0.9s'
        from='0 18 18'
        repeatCount='indefinite'
        to='360 18 18'
        type='rotate'
      />
    )}
  </circle>
)

/** The normalized arc starts at twelve o'clock and follows the native recording. */
export const RadialPlayDial = ({
  playing,
  progress,
  waiting
}: {
  playing: boolean
  progress: number
  waiting: boolean
}): VNode => (
  <svg aria-hidden='true' fill='none' height='34' viewBox='0 0 36 36' width='34'>
    <circle class='tm-talk-dial-track' cx='18' cy='18' r='14' stroke-width='1.4' />
    <path class='tm-talk-dial-ticks' d='M18 1.2V3.4M34.8 18H32.6M18 34.8V32.6M1.2 18H3.4' />
    <circle
      cx='18'
      cy='18'
      pathLength='1'
      r='14'
      stroke='currentColor'
      stroke-dasharray='1'
      stroke-dashoffset={svg.fixed(1 - progress, 4)}
      stroke-linecap='round'
      stroke-width='2'
      transform='rotate(-90 18 18)'
    />
    {waiting && waitingRing()}
    {playing ? (
      <g fill='currentColor'>
        <rect height='9.2' rx='0.9' width='2.6' x='13.6' y='13.4' />
        <rect height='9.2' rx='0.9' width='2.6' x='19.8' y='13.4' />
      </g>
    ) : (
      <path class='tm-talk-dial-glyph' d='M15.1 13.1L23.3 18L15.1 22.9Z' />
    )}
  </svg>
)

export const IconPrev = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path
      d='M10.2 3.2L5.4 8L10.2 12.8'
      fill='none'
      stroke='currentColor'
      stroke-linecap='round'
      stroke-linejoin='round'
      stroke-width='1.6'
    />
  </svg>
)

export const IconNext = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path
      d='M5.8 3.2L10.6 8L5.8 12.8'
      fill='none'
      stroke='currentColor'
      stroke-linecap='round'
      stroke-linejoin='round'
      stroke-width='1.6'
    />
  </svg>
)

export const IconTranscript = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path
      d='M2.5 4H13.5M2.5 8H11M2.5 12H8.5'
      fill='none'
      stroke='currentColor'
      stroke-linecap='round'
      stroke-width='1.6'
    />
  </svg>
)

export const IconClose = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M4 4L12 12M12 4L4 12' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='1.6' />
  </svg>
)

export const IconVolume = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M3 6.2H5.6L9 3.4V12.6L5.6 9.8H3Z' fill='currentColor' />
    <path
      d='M11.2 5.4C12.2 6.3 12.2 9.7 11.2 10.6M12.9 3.8C14.7 5.6 14.7 10.4 12.9 12.2'
      fill='none'
      stroke='currentColor'
      stroke-linecap='round'
      stroke-width='1.4'
    />
  </svg>
)

export const IconMuted = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M3 6.2H5.6L9 3.4V12.6L5.6 9.8H3Z' fill='currentColor' />
    <path d='M11 6L14 10M14 6L11 10' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='1.5' />
  </svg>
)

export const IconZoom = ({ zoomed }: { zoomed: boolean }): VNode => (
  <svg
    aria-hidden='true'
    class='tm-talk-ico'
    fill='none'
    stroke='currentColor'
    stroke-linecap='round'
    stroke-width='1.5'
    viewBox='0 0 16 16'
  >
    <circle cx='6.5' cy='6.5' r='5' />
    <path d='M10.2 10.2L14 14M4.4 6.5H8.6' />
    {!zoomed && <path d='M6.5 4.4V8.6' />}
  </svg>
)

export const IconLink = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path
      d='M6.6 9.4L9.4 6.6M5.2 10.8L4.1 11.9C3.1 12.9 1.6 11.4 2.6 10.4L4.4 8.6C5.4 7.6 6.9 9.1 5.9 10.1M10.8 5.2L11.9 4.1C12.9 3.1 14.4 4.6 13.4 5.6L11.6 7.4C10.6 8.4 9.1 6.9 10.1 5.9'
      fill='none'
      stroke='currentColor'
      stroke-linecap='round'
      stroke-width='1.5'
    />
  </svg>
)

export const IconCheck = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path
      d='M3.2 8.4L6.4 11.6L12.8 4.6'
      fill='none'
      stroke='currentColor'
      stroke-linecap='round'
      stroke-linejoin='round'
      stroke-width='1.8'
    />
  </svg>
)

/** Compact ringed speaker portrait without boilerplate text. */
export const SpeakerDot = ({
  decorative = false,
  size = 'md',
  speaker
}: {
  decorative?: boolean
  size?: 'md' | 'sm'
  speaker: Speaker
}): VNode => {
  const px = size === 'sm' ? 18 : 20
  return (
    <span aria-hidden={decorative} class={['tm-talk-sp', hueClass(speaker)]} title={PEOPLE[speaker].name}>
      <img
        alt={PEOPLE[speaker].name}
        class={['tm-talk-sp-img', size === 'sm' ? 'tm-talk-sp-sm' : 'tm-talk-sp-md']}
        height={px}
        src={PORTRAITS[speaker]}
        width={px}
      />
    </span>
  )
}

/** Numbered beat vernier for the active slide. */
export const BeatVernier = ({ onGo, shown }: { onGo: (stop: Stop) => void; shown: Stop }): VNode => {
  const now = CHAPTERS[shown.slide]!
  return (
    <div aria-label='Slide beats' class='tm-talk-bdots' role='group'>
      {now.beats.map((one, idx) => (
        <button
          aria-label={`Beat ${numbered(idx + 1)}: ${one.name}`}
          aria-pressed={idx === shown.beat}
          class='tm-talk-bdot'
          key={idx}
          onClick={() => {
            onGo({ beat: idx, slide: shown.slide })
          }}
          title={`${numbered(idx + 1)} · ${one.name} (${clock(one.globalAt)})`}
          type='button'
        >
          <span aria-hidden='true' class='tm-talk-vernier-mark' />
          {numbered(idx + 1)}
        </button>
      ))}
    </div>
  )
}
