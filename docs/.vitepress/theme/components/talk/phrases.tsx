import type { VNode } from 'vue'

import type { FactChip, SemanticKind } from './cues.ts'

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

export interface Links {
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
export function annotateText(text: string, links: Links, heard: number): (string | VNode)[] {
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
    nodes.push(...inked(span.start, heard, cursor, text), token(span, text, links, heard))
    cursor = span.end
  }
  nodes.push(...inked(text.length, heard, cursor, text))
  return nodes
}
