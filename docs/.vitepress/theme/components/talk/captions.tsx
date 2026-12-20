import type { VNode } from 'vue'

import type { FactChip, SemanticKind } from './cues.ts'
import { type Beat, said }             from './stops.ts'

export { cueOf } from './cues.ts'
export type { SemanticKind } from './cues.ts'

/**
 * Ordered semantic matcher table for live talk-track captioning. Longer, more
 * specific phrases come first so they win over substrings.
 */
const RULES: readonly { kind: SemanticKind, re: RegExp }[] = [
  { kind: 'emma', re: /\b(?:Emma Morse|Emma's equation|Emma's question|Emma)\b/gu },
  { kind: 'kaylee', re: /\b(?:Kaylee Faherty|Kaylee's map|Kaylee)\b/gu },
  { kind: 'james', re: /\b(?:James Parkington|James)\b/gu },
  {
    kind : 'place',
    re   : /\b(?:Dr\. Hannah Baranes|Dr\. Baranes|Gulf of Maine Research Institute|National Weather Service|U\.S\. East Coast|Seavey Island|East Boothbay|Jordan's Pier|Lindsey Brook|Bar Harbor|Fore River|Main Street|Stonington|Jonesport|Kennebec|Machias|Portland|Australia|NERACOOS|NOAA|USGS|Maine|Bath|tidemark\.fyi)\b/gu
  },
  {
    kind : 'metric',
    re   : /\$75,000 to over a million dollars|\b(?:3,309 looks|3,173|21 days|16 forecast points|12 NOAA gauges|17 low-cost gauges|10 of the 17|8 of those|eight of seventeen|four big misses|other four|other 9|five anchors|five|27 corrections|4 held|16 didn't hold up|7 that are still open|within 5 centimeters|within 5 cm|within 5 kilometers|within 5|about a centimeter|3\.3 centimeters|30 centimeters|20 kilometers|3 centimeters|3 cm|80 and 73 centimeters|39 centimeters|40 centimeter jump|1\.6 centimeters|0\.8 centimeters|about 10 cm|three to four centimeters|over a hundred passes|tens of centimeters|about half the gauges|October 20, 2025|2022|January 2024|November|one unknown|two)\b/gu
  },
  {
    kind : 'datum',
    re   : /\b(?:Surface Water and Ocean Topography|North American reference frame|median absolute deviation|real-time GPS network|Blewitt's GNSS land motion|satellite's ellipsoid|geoid's height|h plus d equals z|NAVD 88|NAVD88|SWOT|GNSS|MAD|network fit|offset and a tilt|pass offsets and tilts|residuals?|ellipsoid|altimetry|benchmark|yardstick|datums?|median|mean)\b|(?<=\b(?:the|call|Turning|supplies|hold|takes|equals)\s)[dhz]\b/gu
  },
  {
    kind : 'key',
    re   : /\b(?:corrected for how the land itself moves|the gap we set out to fill|flag a gauge whose datum is wrong|a satellite can already do the survey crew's job|reproduces from a fresh clone|stand in for the survey|pull SWOT's error away from each survey's|leave out one gauge at a time|split the error by its sources|step by step|makes SWOT our yardstick|turned out not to be SWOT at all|already fixed their datums|one of the gauges SWOT flagged|single command)\b/gu
  }
]

interface Span {
  end   : number
  kind  : SemanticKind
  start : number
}

/**
 * Splits a spoken talk-track string into plain text and bold, color-coded
 * semantic segments without overlapping spans.
 */
function annotateText(text: string): (string | VNode)[] {
  const found: Span[] = []
  for (const rule of RULES) {
    rule.re.lastIndex = 0
    for (const match of text.matchAll(rule.re)) {
      const start = match.index
      const end   = start + match[0].length
      if (!found.some(span => start < span.end && end > span.start)) {
        found.push({ end, kind: rule.kind, start })
      }
    }
  }
  found.sort((a, b) => a.start - b.start)
  const nodes: (string | VNode)[] = []
  let cursor = 0
  for (const span of found) {
    if (span.start > cursor) nodes.push(text.slice(cursor, span.start))
    nodes.push(
      <strong class={['tm-talk-tok', `tm-talk-tok-${span.kind}`]} key={`${span.start}-${span.end}`}>
        {text.slice(span.start, span.end)}
      </strong>
    )
    cursor = span.end
  }
  if (cursor < text.length) nodes.push(text.slice(cursor))
  return nodes
}

/**
 * Annotated spoken beat caption in Literata with interactive semantic
 * cross-highlighting.
 */
export const SpokenCaption = ({
  beat,
  cls,
  focusKind
}: {
  beat      : Beat
  cls       : string
  focusKind : SemanticKind | null
}): VNode => {
  const raw = said(beat)
  if (!raw) return <p class={[cls, 'tm-talk-unsaid']}>Visual beat — no spoken line.</p>
  return <p class={cls} data-focus={focusKind ?? undefined}>{annotateText(raw)}</p>
}

/**
 * Non-boxed tactile fact tokens (tracked uppercase mono key + Literata value;
 * clicking highlights matching semantic tokens in the spoken caption).
 */
export const FactTokens = ({
  facts,
  focusKind,
  onToggleFocus
}: {
  facts         : readonly FactChip[]
  focusKind     : SemanticKind | null
  onToggleFocus : (kind: SemanticKind) => void
}): VNode => (
  <div aria-label='Beat key facts' class='tm-talk-facts' role='group'>
    {facts.map((fact, idx) => {
      const active = focusKind === fact.kind
      return (
        <button
          aria-pressed={active}
          class={['tm-talk-fact', `tm-talk-fk-${fact.kind}`, active && 'tm-talk-fact-on']}
          key={`${fact.label}-${idx}`}
          onClick={() => { onToggleFocus(fact.kind) }}
          title={`${fact.label}: ${fact.value}`}
          type='button'
        >
          <span aria-hidden='true' class='tm-talk-fdot' />
          <span class='tm-talk-fkey'>{fact.label}</span>
          <span class='tm-talk-fval'>{fact.value}</span>
        </button>
      )
    })}
  </div>
)
