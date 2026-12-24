import type { Ref, ShallowRef, VNode } from 'vue'

import type { FactChip, SemanticKind } from './cues.ts'
import { momentOf } from './moments.ts'
import type { LinkedFact, Links } from './phrases.tsx'
import { markRunOn, markScrolled } from './run-on.ts'
import { type Chapter, PEOPLE, clock, numbered, ratio } from './stops.ts'

/** The second a fact is said, past which its card lights for `FLASH` seconds. */
const FLASH = 1.6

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
              <i key={each.index} style={{ left: `${ratio((100 * each.at) / chapter.seconds)}%` }} />
            ))}
            <b style={{ left: `${ratio(100 * share)}%` }} />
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

/** Opens a popover that Escape had shut. */
function reopen(event: Event): void {
  delete (event.currentTarget as HTMLElement).dataset.shut
}

/**
 * Holds a fact's chip and, on hover or focus, the sentence that says it, its
 * place in the slide, and a button that plays from there.
 */
export function factCard(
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

/**
 * Names the fact held on, with the button that lets it go, in a slot that keeps
 * its height while no fact is held.
 */
export function linkedSlot(selected: Ref<LinkedFact | undefined>): VNode {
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
 * How a beat's facts light the words and take a press: the held fact stands
 * over the one under the pointer, and a second press lets it go.
 */
export function linksOf(
  facts: readonly FactChip[],
  hovered: ShallowRef<FactChip | undefined>,
  selected: Ref<LinkedFact | undefined>
): Links {
  return {
    active: selected.value?.fact ?? hovered.value,
    facts,
    preview: fact => {
      if (!selected.value) hovered.value = fact
    },
    selected: selected.value?.fact,
    toggle: (fact, event) => {
      hovered.value = undefined
      selected.value = selected.value?.fact === fact ? undefined : { fact, origin: event.currentTarget as HTMLElement }
    }
  }
}
