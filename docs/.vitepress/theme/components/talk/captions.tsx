import { type PropType, type Ref, type VNode, defineComponent, shallowRef } from 'vue'

import type { FactChip, SemanticKind } from './cues.ts'
import { SpeakerDot } from './icons.tsx'
import { heardTo, momentOf } from './moments.ts'
import { type Beat, type Chapter, PEOPLE, clock, numbered } from './stops.ts'

export { cueOf } from './cues.ts'

/**
 * Ordered semantic matcher table for live talk-track captioning. Longer, more
 * specific phrases come first so they win over substrings.
 */
const RULES: readonly { kind: SemanticKind; re: RegExp }[] = [
  { kind: 'emma', re: /\b(?:Emma Morse|Emma's equation|Emma's question|Emma)\b/gu },
  { kind: 'kaylee', re: /\b(?:Kaylee Faherty|Kaylee's map|Kaylee)\b/gu },
  { kind: 'james', re: /\b(?:James Parkington|James)\b/gu },
  {
    kind: 'place',
    re: /\b(?:Dr\. Hannah Baranes|Dr\. Baranes|Gulf of Maine Research Institute|National Weather Service|U\.S\. East Coast|Tidemark|Seavey Island|East Boothbay|Jordan's Pier|Lindsey Brook|Bar Harbor|Fore River|Main Street|Stonington|Jonesport|Kennebec|Machias|Portland|Australia|NERACOOS|NOAA|USGS|Maine|Bath|tidemark\.fyi)\b/gu
  },
  {
    kind: 'metric',
    re: /\$75,000 to over a million dollars|\b(?:3,309 looks|3,173|21 days|16 forecast points|12 NOAA gauges|17 low-cost gauges|10 of the 17|8 of those|eight of seventeen|four big misses|other four|other 9|five anchors|five|27 corrections|4 held|16 didn't hold up|7 that are still open|within 5 centimeters|within 5 cm|within 5 kilometers|within 5|about a centimeter|3\.3 centimeters|30 centimeters|20 kilometers|3 centimeters|3 cm|80 and 73 centimeters|39 centimeters|40 centimeter jump|1\.6 centimeters|0\.8 centimeters|about 10 cm|three to four centimeters|over a hundred passes|tens of centimeters|about half the gauges|October 20, 2025|2022|January 2024|November|one unknown|two)\b/gu
  },
  {
    kind: 'datum',
    re: /\b(?:Surface Water and Ocean Topography|North American reference frame|median absolute deviation|real-time GPS network|Blewitt's GNSS land motion|satellite's ellipsoid|geoid's height|h plus d equals z|NAVD 88|NAVD88|SWOT|GNSS|MAD|network fit|offset and a tilt|pass offsets and tilts|residuals?|ellipsoid|altimetry|benchmark|yardstick|datums?|median|mean)\b|(?<=\b(?:the|call|Turning|supplies|hold|takes|equals)\s)[dhz]\b/gu
  },
  {
    kind: 'key',
    re: /\b(?:corrected for how the land itself moves|the gap we set out to fill|flag a gauge whose datum is wrong|a satellite can already do the survey crew's job|reproduces from a fresh clone|stand in for the survey|pull SWOT's error away from each survey's|leave out one gauge at a time|split the error by its sources|step by step|makes SWOT our yardstick|turned out not to be SWOT at all|already fixed their datums|one of the gauges SWOT flagged|single command)\b/gu
  }
]

interface Span {
  end: number
  fact?: FactChip
  kind: SemanticKind
  start: number
}

const TRAILING_PUNCT = /^[,.;:?!]/u

/** Resolves a phrase's natural semantic hue when a rule matches it verbatim. */
function kindFor(phrase: string, fallback: SemanticKind): SemanticKind {
  for (const rule of RULES) {
    rule.re.lastIndex = 0
    const hit = rule.re.exec(phrase)
    if (hit && hit.index === 0 && hit[0].length === phrase.length) return rule.kind
  }
  return fallback
}

export interface LinkedFact {
  fact: FactChip
  origin: HTMLElement
}

interface Links {
  active: FactChip | undefined
  facts: readonly FactChip[]
  preview: (fact?: FactChip) => void
  selected: FactChip | undefined
  toggle: (fact: FactChip, event: Event) => void
}

/** Cuts `text` from `start` to `end` where the voice has reached, marking the part already said. */
function inked(end: number, heard: number, start: number, text: string): (string | VNode)[] {
  const reached = Math.max(start, Math.min(end, heard))
  return [
    ...(reached > start ? [<span class='tm-talk-heard'>{text.slice(start, reached)}</span>] : []),
    ...(end > reached ? [text.slice(reached, end)] : [])
  ]
}

function token(span: Span, text: string, links: Links, heard: number): VNode {
  const { end, fact, kind, start } = span
  const tight = TRAILING_PUNCT.test(text.slice(end))
  const classes = ['tm-talk-tok', `tm-talk-tok-${kind}`, tight && 'tm-talk-tok-tight']
  const phrase = inked(end, heard, start, text)
  if (!fact)
    return (
      <strong class={classes} key={start}>
        {phrase}
      </strong>
    )
  return (
    <span
      aria-pressed={links.selected === fact}
      class={[...classes, links.active === fact && 'tm-talk-highlight']}
      key={start}
      onClick={event => {
        event.stopPropagation()
        links.toggle(fact, event)
      }}
      onKeydown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        if (!event.repeat) links.toggle(fact, event)
      }}
      onMouseenter={() => {
        links.preview(fact)
      }}
      onMouseleave={() => {
        links.preview()
      }}
      role='button'
      tabindex={0}
      title={`${fact.label}: ${fact.value}`}
    >
      {phrase}
    </span>
  )
}

/** Match exact links before general terms so two facts can share a color. */
function annotateText(text: string, links: Links, heard: number): (string | VNode)[] {
  const found: Span[] = []
  for (const fact of links.facts) {
    for (const phrase of fact.phrases) {
      const start = text.indexOf(phrase)
      if (start >= 0) found.push({ end: start + phrase.length, fact, kind: kindFor(phrase, fact.kind), start })
    }
  }
  for (const rule of RULES) {
    rule.re.lastIndex = 0
    for (const match of text.matchAll(rule.re)) {
      const start = match.index
      const end = start + match[0].length
      if (!found.some(span => start < span.end && end > span.start)) {
        found.push({ end, kind: rule.kind, start })
      }
    }
  }
  found.sort((a, b) => a.start - b.start)
  const nodes: (string | VNode)[] = []
  let cursor = 0
  for (const span of found) {
    nodes.push(...inked(span.start, heard, cursor, text))
    nodes.push(token(span, text, links, heard))
    cursor = span.end
  }
  nodes.push(...inked(text.length, heard, cursor, text))
  return nodes
}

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

/** The second a fact is said, past which its card lights for `FLASH` seconds. */
const FLASH = 1.6

/**
 * Holds a fact's chip and, on hover or focus, the sentence that says it, its
 * place in the slide, and a button that plays from there.
 */
function factCard(
  chapter : Chapter,
  beat    : number,
  fact    : FactChip,
  links   : Links,
  play    : { from: (seconds: number) => void, playing: boolean, time: number }
): VNode {
  const said  = momentOf(chapter, beat, fact)
  const heard = play.time >= said.at
  const share = Math.max(0, Math.min(1, (said.at - chapter.at) / chapter.seconds))
  const open  = (event: Event): void => {
    delete (event.currentTarget as HTMLElement).dataset.shut
  }
  return (
    <div
      class={[
        'tm-talk-card',
        heard ? 'tm-talk-card-said' : 'tm-talk-card-unsaid',
        heard && play.playing && play.time - said.at < FLASH && 'tm-talk-card-fresh'
      ]}
      key={fact.label}
      onFocusout={open}
      onKeydown={(event: KeyboardEvent) => {
        if (event.key === 'Escape') (event.currentTarget as HTMLElement).dataset.shut = ''
      }}
      onMouseleave={open}
      style={{ '--tm-fk': `var(--tm-talk-${fact.kind})` }}
    >
      {factChip(fact, links, clock(said.at))}
      <div class='tm-talk-pop'>
        <div class='tm-talk-popsheet'>
          <p class='tm-talk-popline'>
            <span>{`Said at ${clock(said.at)} by ${PEOPLE[chapter.speaker].name}`}</span>
          </p>
          <p class='tm-talk-quote'>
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
              play.from(said.at)
            }}
            type='button'
          >
            <span>{`PLAY FROM ${clock(said.at)}`}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

/** Keep the seek button beside the inline phrase controls, with focus on the whole line. */
function timedLine(
  line   : Beat['lines'][number],
  links  : Links,
  spoken : number,
  seek   : (at: number) => void,
  time   : number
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
    const hovered = shallowRef<FactChip>()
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
              <span aria-hidden='true' class='tm-talk-voice-sep'>·</span>
              <span class='tm-talk-beatname'>{props.beat.name}</span>
            </div>
            <p class='tm-talk-caption'>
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
          </div>
        </div>
      )
    }
  }
})
