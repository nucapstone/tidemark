import { useResizeObserver } from '@vueuse/core'
import { type PropType, type Ref, type VNode, defineComponent, shallowRef, watch } from 'vue'

import type { FactChip } from './cues.ts'
import { factCard, linkedSlot, linksOf } from './facts.tsx'
import { SpeakerDot } from './icons.tsx'
import { heardTo } from './moments.ts'
import { type LinkedFact, type Links, annotateText } from './phrases.tsx'
import { markRunOn, markScrolled } from './run-on.ts'
import { type Beat, type Chapter, PEOPLE, clock } from './stops.ts'

export { cueOf } from './cues.ts'
export type { LinkedFact } from './phrases.tsx'

/** Keep the seek button beside the inline phrase controls, with focus on the whole line. */
function timedLine(
  line: Beat['lines'][number],
  links: Links,
  spoken: number,
  seek: (at: number) => void,
  time: number
): VNode {
  return (
    <span key={line.index}>
      <span
        aria-current={line.index === spoken ? 'true' : undefined}
        class='tm-talk-line'
        onClick={() => {
          seek(line.at)
        }}
        title={`Seek to ${clock(line.at)}`}
      >
        <button
          aria-label={`Seek to ${clock(line.at)}`}
          class='tm-talk-sr tm-talk-line-seek'
          onKeydown={event => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            if (!event.repeat) seek(line.at)
          }}
          type='button'
        />
        {annotateText(line.words, links, heardTo(line, time))}
      </span>{' '}
    </span>
  )
}

/**
 * Cuts a caption longer than its room to a whole number of `line` heights, so
 * no line stands in part under the speaker's heading once it scrolls.
 */
function holdWholeLines(caption: HTMLElement, line: number): void {
  const scrolled = caption.scrollTop
  caption.style.maxHeight = ''
  if (caption.scrollHeight - caption.clientHeight > 1)
    caption.style.maxHeight = `${Math.max(1, Math.floor(caption.clientHeight / line)) * line}px`
  caption.scrollTop = scrolled
}

/**
 * Scrolls a caption in its own box by whole lines, leaving the page where it is,
 * until the line holding the last word said stands above the box's last line.
 */
function followWords(caption: HTMLElement): void {
  const line = Number(getComputedStyle(caption).lineHeight.replace('px', ''))
  holdWholeLines(caption, line)
  const said = [...caption.querySelectorAll('.tm-talk-heard')].at(-1)
  if (said) {
    const box = caption.getBoundingClientRect()
    const last = said.getBoundingClientRect()
    const foot = box.bottom - line
    if (last.bottom > foot || last.bottom <= box.top)
      caption.scrollTop = Math.ceil((caption.scrollTop + last.bottom - foot) / line) * line
  } else caption.scrollTop = 0
  markRunOn(caption)
}

/**
 * Each timed line is a separate control, wrapping like ordinary prose. Keep
 * the selected fact local to this beat even when two facts share a color.
 */
export const BeatCaption = defineComponent({
  name: 'BeatCaption',
  props: {
    beat: { required: true, type: Object as PropType<Beat> },
    chapter: { required: true, type: Object as PropType<Chapter> },
    facts: { required: true, type: Array as PropType<readonly FactChip[]> },
    onPlayFrom: { required: true, type: Function as PropType<(time: number) => void> },
    onSeek: { required: true, type: Function as PropType<(time: number) => void> },
    playing: { required: true, type: Boolean },
    selected: { required: true, type: Object as PropType<Ref<LinkedFact | undefined>> },
    spoken: { required: true, type: Number },
    time: { required: true, type: Number }
  },
  setup(props) {
    const { selected } = props
    const caption = shallowRef<HTMLElement>()
    const hovered = shallowRef<FactChip>()
    const follow = (): void => {
      if (caption.value) followWords(caption.value)
    }
    // Resizing the observed box inside its observer's callback raises a loop error.
    useResizeObserver(caption, () => requestAnimationFrame(follow))
    watch(
      [() => props.beat, () => props.beat.lines.reduce((heard, line) => heard + heardTo(line, props.time), 0)],
      follow,
      { flush: 'post' }
    )
    return (): VNode => {
      const links = linksOf(props.facts, hovered, selected)
      return (
        <div class='tm-talk-readout'>
          <div aria-live={props.playing ? 'off' : 'polite'} class='tm-talk-voice'>
            <div class='tm-talk-voice-head'>
              <SpeakerDot decorative speaker={props.chapter.speaker} />
              <span class='tm-talk-speaker'>{PEOPLE[props.chapter.speaker].name}</span>
              <span aria-hidden='true' class='tm-talk-voice-sep'>
                ·
              </span>
              <span class='tm-talk-beatname'>{props.beat.name}</span>
            </div>
            <p class='tm-talk-caption' onScroll={markScrolled} ref={caption}>
              {props.beat.lines.map(line => timedLine(line, links, props.spoken, props.onSeek, props.time))}
            </p>
          </div>
          <div aria-label='Beat key facts' class='tm-talk-facts' role='group'>
            {props.facts.map(fact =>
              factCard(props.chapter, props.beat.index, fact, links, {
                from: props.onPlayFrom,
                playing: props.playing,
                time: props.time
              })
            )}
            {linkedSlot(selected)}
          </div>
        </div>
      )
    }
  }
})
