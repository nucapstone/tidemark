import { useEventListener, useResizeObserver } from '@vueuse/core'
import { type PropType, type Ref, type VNode, computed, defineComponent, shallowRef, watch } from 'vue'

import type { FactChip } from './cues.ts'
import { factCard, linkedSlot, linksOf } from './facts.tsx'
import { SpeakerDot } from './icons.tsx'
import { heardTo } from './moments.ts'
import { type LinkedFact, type Links, annotateText } from './phrases.tsx'
import { type Beat, type Chapter, PEOPLE, clock } from './stops.ts'

export { cueOf } from './cues.ts'
export type { LinkedFact } from './phrases.tsx'

/**
 * What one layout of a caption holds, its lengths in CSS pixels, with each
 * word's foot and the count of characters said before it.
 */
interface Laid {
  at: number
  height: number
  line: number
  most: number
  words: { bottom: number; start: number }[]
}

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

/** A caption's line height in CSS pixels. */
const lineOf = (caption: HTMLElement): number => Number(getComputedStyle(caption).lineHeight.replace('px', ''))

/**
 * Cuts a caption longer than its room to a whole number of `line` heights, so
 * no line stands in part under the speaker's heading once it scrolls.
 */
function holdWholeLines(caption: HTMLElement): void {
  const scrolled = caption.scrollTop
  caption.style.maxHeight = ''
  if (caption.scrollHeight - caption.clientHeight > 1) {
    const line = lineOf(caption)
    caption.style.maxHeight = `${Math.max(1, Math.floor(caption.clientHeight / line)) * line}px`
  }
  caption.scrollTop = scrolled
}

/**
 * Scrolls a caption in its own box by whole lines, leaving the page where it is,
 * until the line holding the last of the `heard` characters stands above the
 * box's last line. It reads nothing from the page.
 */
function followWords(caption: HTMLElement, heard: number, laid: Laid): void {
  const said = laid.words.findLast(word => word.start < heard)
  const foot = laid.height - laid.line
  let next = heard ? laid.at : 0
  if (said && (said.bottom - laid.at > foot || said.bottom <= laid.at))
    next = Math.min(laid.most, Math.max(0, Math.ceil((said.bottom - foot) / laid.line) * laid.line))
  if (next !== laid.at) caption.scrollTop = laid.at = next
  caption.toggleAttribute('data-more', laid.most - laid.at > 1)
}

/** Reads a caption's box, and where each word stands where it overflows. */
function laidOut(caption: HTMLElement): Laid {
  const at = caption.scrollTop
  const height = caption.clientHeight
  const most = caption.scrollHeight - height
  const words: Laid['words'] = []
  if (most <= 1) return { at, height, line: 0, most, words }
  const line = lineOf(caption)
  const top = caption.getBoundingClientRect().top - at
  const range = document.createRange()
  let before = 0
  for (const row of caption.querySelectorAll('.tm-talk-line')) {
    const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
    for (let text = texts.nextNode() as Text | null; text; text = texts.nextNode() as Text | null) {
      for (const word of text.data.matchAll(/\S+/gu)) {
        range.setStart(text, word.index)
        range.setEnd(text, word.index + word[0].length)
        words.push({ bottom: range.getBoundingClientRect().bottom - top, start: before + word.index })
      }
      before += text.length
    }
  }
  return { at, height, line, most, words }
}

/**
 * Keeps `caption` following the words heard of its beat, measuring it once a
 * beat and again as its box or a face changes. Returns what its scroll calls.
 */
function useFollowing(caption: Ref<HTMLElement | undefined>, beat: () => Beat, heard: () => number): () => void {
  const said = computed(heard)
  let laid: Laid | undefined
  const follow = (): void => {
    if (caption.value && laid) followWords(caption.value, said.value, laid)
  }
  const measure = (): void => {
    if (!caption.value) return
    holdWholeLines(caption.value)
    laid = laidOut(caption.value)
    follow()
  }
  // Resizing the observed box inside its observer's callback raises a loop error.
  const later = (): void => {
    requestAnimationFrame(measure)
  }
  useResizeObserver(caption, later)
  // A held box keeps its size as the window grows, so only the window reports that.
  useEventListener(globalThis.window, 'resize', later)
  useEventListener(globalThis.document?.fonts, 'loadingdone', measure)
  watch(beat, measure, { flush: 'post' })
  watch(said, follow, { flush: 'post' })
  // A scroll by hand moves the place the next word is followed from.
  return () => {
    if (!caption.value || !laid) return
    laid.at = caption.value.scrollTop
    caption.value.toggleAttribute('data-more', laid.most - laid.at > 1)
  }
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
    const scrolled = useFollowing(
      caption,
      () => props.beat,
      () => props.beat.lines.reduce((sum, line) => sum + heardTo(line, props.time), 0)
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
            <p class='tm-talk-caption' onScroll={scrolled} ref={caption}>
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
