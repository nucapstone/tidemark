import { useResizeObserver } from '@vueuse/core'
import { type PropType, type Ref, type VNode, defineComponent, shallowRef, watch } from 'vue'

import type { FactChip, SemanticKind } from './cues.ts'
import { SpeakerDot } from './icons.tsx'
import { heardTo, momentOf } from './moments.ts'
import { type LinkedFact, type Links, annotateText } from './phrases.tsx'
import { type Beat, type Chapter, PEOPLE, clock, numbered } from './stops.ts'

export { cueOf } from './cues.ts'
export type { LinkedFact } from './phrases.tsx'

function factDot(kind: SemanticKind): VNode {
  if (kind !== 'team') return <span aria-hidden='true' class='tm-talk-fdot' />
  return (
    <span aria-hidden='true' class='tm-talk-fdot-tri'>
      <span class='tm-talk-fdot-s tm-talk-hue-celadon' />
      <span class='tm-talk-fdot-s tm-talk-hue-ube' />
      <span class='tm-talk-fdot-s tm-talk-hue-apricot' />
    </span>
  )
}

/**
 * Joins each figure to the word after it, and a range or a count to its other
 * end, so a value wraps only between figures.
 */
function unbroken(value: string): string {
  return value.replaceAll(/\d\S* (?:(?:of|–) )?/gu, figure => figure.replaceAll(' ', '\u00A0'))
}

function factChip(fact: FactChip, links: Links, when: string): VNode {
  return (
    <button
      aria-pressed={links.selected === fact}
      class={['tm-talk-fact', `tm-talk-fk-${fact.kind}`, links.active === fact && 'tm-talk-fact-on']}
      key={fact.label}
      onBlur={() => {
        links.preview()
      }}
      onClick={event => {
        links.toggle(fact, event)
      }}
      onFocus={() => {
        links.preview(fact)
      }}
      onMouseenter={() => {
        links.preview(fact)
      }}
      onMouseleave={() => {
        links.preview()
      }}
      title={`${fact.label}: ${fact.value}`}
      type='button'
    >
      {factDot(fact.kind)}
      <span class='tm-talk-fkey'>{fact.label}</span>
      <span class='tm-talk-fval'>{unbroken(fact.value)}</span>
      <span class='tm-talk-fwhen'>{when}</span>
    </button>
  )
}

/** The popover saying when and by whom a fact is said, with a button that plays from there. */
function factPop(
  chapter: Chapter,
  fact: FactChip,
  said: ReturnType<typeof momentOf>,
  from: (seconds: number) => void
): VNode {
  const share = Math.max(0, Math.min(1, (said.at - chapter.at) / chapter.seconds))
  return (
    <div class='tm-talk-pop'>
      <div class='tm-talk-popsheet'>
        <p class='tm-talk-popline'>
          <span>{`Said at ${clock(said.at)} by ${PEOPLE[chapter.speaker].name}`}</span>
        </p>
        <p class='tm-talk-quote' onScroll={markScrolled} tabindex={0}>
          {said.before}
          <mark>{said.phrase}</mark>
          {said.after}
        </p>
        <div class='tm-talk-popline'>
          <span>{`Slide ${numbered(chapter.n)}`}</span>
          <span aria-hidden='true' class='tm-talk-poprule'>
            {chapter.beats.slice(1).map(each => (
              <i key={each.index} style={{ left: `${(100 * each.at) / chapter.seconds}%` }} />
            ))}
            <b style={{ left: `${100 * share}%` }} />
          </span>
          <span>{`${clock(said.at - chapter.at)} of ${clock(chapter.seconds)}`}</span>
        </div>
        <button
          class='tm-talk-tbtn tm-talk-popplay'
          onClick={() => {
            from(said.at)
          }}
          type='button'
        >
          <span>{`PLAY FROM ${clock(said.at)}`}</span>
        </button>
      </div>
    </div>
  )
}

/** Marks the quote of a card as the pointer or the focus reaches it. */
function markQuote(event: Event): void {
  markRunOn((event.currentTarget as HTMLElement).querySelector<HTMLElement>('.tm-talk-quote')!)
}

/** Marks a box again as it scrolls. */
function markScrolled(event: Event): void {
  markRunOn(event.currentTarget as HTMLElement)
}

/** Opens a popover that Escape had shut. */
function reopen(event: Event): void {
  delete (event.currentTarget as HTMLElement).dataset.shut
}

/** The second a fact is said, past which its card lights for `FLASH` seconds. */
const FLASH = 1.6

/**
 * Holds a fact's chip and, on hover or focus, the sentence that says it, its
 * place in the slide, and a button that plays from there.
 */
function factCard(
  chapter: Chapter,
  beat: number,
  fact: FactChip,
  links: Links,
  play: { from: (seconds: number) => void; playing: boolean; time: number }
): VNode {
  const said = momentOf(chapter, beat, fact)
  const heard = play.time >= said.at
  return (
    <div
      class={[
        'tm-talk-card',
        heard ? 'tm-talk-card-said' : 'tm-talk-card-unsaid',
        heard && play.playing && play.time - said.at < FLASH && 'tm-talk-card-fresh'
      ]}
      key={fact.label}
      onFocusin={markQuote}
      onFocusout={reopen}
      onKeydown={(event: KeyboardEvent) => {
        if (event.key === 'Escape') (event.currentTarget as HTMLElement).dataset.shut = ''
      }}
      onMouseenter={markQuote}
      onMouseleave={reopen}
      style={{ '--tm-fk': `var(--tm-talk-${fact.kind})` }}
    >
      {factChip(fact, links, clock(said.at))}
      {factPop(chapter, fact, said, play.from)}
    </div>
  )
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

/** Marks a box with more below it, whose last line then fades out. */
function markRunOn(box: HTMLElement): void {
  box.toggleAttribute('data-more', box.scrollHeight - box.clientHeight - box.scrollTop > 1)
}

/**
 * Scrolls a caption in its own box by whole lines, leaving the page where it is,
 * until the line holding the last word said stands above the box's last line.
 */
function followWords(caption: HTMLElement): void {
  const said = [...caption.querySelectorAll('.tm-talk-heard')].at(-1)
  if (!said) caption.scrollTop = 0
  else {
    const line = Number.parseFloat(getComputedStyle(caption).lineHeight)
    const box = caption.getBoundingClientRect()
    const last = said.getBoundingClientRect()
    const foot = box.bottom - line
    if (last.bottom > foot || last.bottom <= box.top)
      caption.scrollTop = Math.ceil((caption.scrollTop + last.bottom - foot) / line) * line
  }
  markRunOn(caption)
}

/**
 * Names the fact held on, with the button that lets it go, in a slot that keeps
 * its height while no fact is held.
 */
function linkedSlot(selected: Ref<LinkedFact | undefined>): VNode {
  const held = selected.value
  return (
    <div class={['tm-talk-linked', held && `tm-talk-fk-${held.fact.kind}`]} role='status'>
      {held && [
        <span class='tm-talk-linked-tag'>
          <span aria-hidden='true' class='tm-talk-fdot' />
          <span>LINKED · {held.fact.label}</span>
        </span>,
        <button
          class='tm-talk-zbtn'
          onClick={() => {
            held.origin.focus()
            selected.value = undefined
          }}
          type='button'
        >
          <span>CLEAR</span>
        </button>
      ]}
    </div>
  )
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
    useResizeObserver(caption, follow)
    watch(
      [() => props.beat, () => props.beat.lines.reduce((heard, line) => heard + heardTo(line, props.time), 0)],
      follow,
      { flush: 'post' }
    )
    return (): VNode => {
      const links: Links = {
        active: selected.value?.fact ?? hovered.value,
        facts: props.facts,
        preview: fact => {
          if (!selected.value) hovered.value = fact
        },
        selected: selected.value?.fact,
        toggle: (fact, event) => {
          hovered.value = undefined
          selected.value =
            selected.value?.fact === fact ? undefined : { fact, origin: event.currentTarget as HTMLElement }
        }
      }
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
            <p
              class='tm-talk-caption'
              onScroll={markScrolled}
              ref={caption}
            >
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
