import type { VNode } from 'vue'

import type { Stop }                                                 from '../../../lib/shared/talk/recording.ts'
import { CHAPTERS, PEOPLE, PORTRAITS, type Speaker, clock, hueClass } from './stops.ts'

/** Crisp minimal SVG icons matching Take 140B. */
export const IconPlay = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M4.5 3.1L12.9 8L4.5 12.9Z' fill='currentColor' />
  </svg>
)

export const IconPause = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <rect fill='currentColor' height='10' rx='1' width='3' x='3.75' y='3' />
    <rect fill='currentColor' height='10' rx='1' width='3' x='9.25' y='3' />
  </svg>
)

export const IconPrev = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M10 3.5L5.5 8L10 12.5' fill='none' stroke='currentColor' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.7' />
  </svg>
)

export const IconNext = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M6 3.5L10.5 8L6 12.5' fill='none' stroke='currentColor' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.7' />
  </svg>
)

export const IconTranscript = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M2.5 4H13.5M2.5 8H11M2.5 12H8.5' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='1.6' />
  </svg>
)

export const IconClose = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M4 4L12 12M12 4L4 12' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='1.7' />
  </svg>
)

export const IconVolume = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M3 6.2H5.6L9 3.4V12.6L5.6 9.8H3Z' fill='currentColor' />
    <path d='M11.2 5.4C12.2 6.3 12.2 9.7 11.2 10.6M12.9 3.8C14.7 5.6 14.7 10.4 12.9 12.2' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='1.4' />
  </svg>
)

export const IconMuted = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M3 6.2H5.6L9 3.4V12.6L5.6 9.8H3Z' fill='currentColor' />
    <path d='M11 6L14 10M14 6L11 10' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='1.5' />
  </svg>
)

export const IconZoom = ({ zoomed }: { zoomed: boolean }): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='1.5' viewBox='0 0 16 16'>
    <circle cx='6.5' cy='6.5' r='5' />
    <path d='M10.2 10.2L14 14M4.4 6.5H8.6' />
    {!zoomed && <path d='M6.5 4.4V8.6' />}
  </svg>
)

export const IconLink = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M6.6 9.4L9.4 6.6M5.2 10.8L4.1 11.9C3.1 12.9 1.6 11.4 2.6 10.4L4.4 8.6C5.4 7.6 6.9 9.1 5.9 10.1M10.8 5.2L11.9 4.1C12.9 3.1 14.4 4.6 13.4 5.6L11.6 7.4C10.6 8.4 9.1 6.9 10.1 5.9' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='1.5' />
  </svg>
)

export const IconCheck = (): VNode => (
  <svg aria-hidden='true' class='tm-talk-ico' viewBox='0 0 16 16'>
    <path d='M3.2 8.4L6.4 11.6L12.8 4.6' fill='none' stroke='currentColor' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.8' />
  </svg>
)

/** Compact ringed speaker portrait without boilerplate text. */
export const SpeakerDot = ({
  size = 'md',
  speaker
}: {
  size?   : 'md' | 'sm'
  speaker : Speaker
}): VNode => {
  const px = size === 'sm' ? 18 : 20
  return (
    <span class={['tm-talk-sp', hueClass(speaker)]} title={PEOPLE[speaker].name}>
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

/** Clickable 1–N beat dots for the active slide. */
export const BeatDots = ({
  onGo,
  shown
}: {
  onGo  : (stop: Stop) => void
  shown : Stop
}): VNode => {
  const now = CHAPTERS[shown.slide]!
  return (
    <div aria-label='Slide beats' class='tm-talk-bdots' role='group'>
      {now.beats.map((one, idx) => (
        <button
          aria-label={`Beat ${idx + 1}: ${one.name}`}
          aria-pressed={idx === shown.beat}
          class='tm-talk-bdot'
          key={idx}
          onClick={() => { onGo({ beat: idx, slide: shown.slide }) }}
          title={`${idx + 1} · ${one.name} (${clock(one.globalAt)})`}
          type='button'
        >
          {idx + 1}
        </button>
      ))}
    </div>
  )
}
