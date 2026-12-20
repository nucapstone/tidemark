import type { Chapter } from './stops.ts'

/**
 * Semantic highlight category for live talk-track captions and key-fact tokens.
 */
export type SemanticKind = 'datum' | 'emma' | 'james' | 'kaylee' | 'key' | 'metric' | 'place'

/**
 * One key-fact token shown beneath a beat's spoken caption.
 */
export interface FactChip {
  readonly kind  : SemanticKind
  readonly label : string
  readonly value : string
}

/**
 * Curated beat-level metadata paired with a beat's spoken words.
 */
export interface BeatCue {
  readonly facts : readonly FactChip[]
}

const f = (kind: SemanticKind, label: string, value: string): FactChip => ({ kind, label, value })

/**
 * Curated beat-level key facts keyed by `slideNumber:beatIndex` (1-indexed slide,
 * 0-indexed beat). Falls back to the beat's own name if a beat changes.
 */
const BEAT_CUES: Readonly<Record<string, readonly FactChip[]>> = {
  '1:0'  : [f('emma', 'TEAM', 'Emma · Kaylee · James'), f('place', 'PROJECT', 'Tidemark')],
  '1:1'  : [f('place', 'PARTNER', 'GMRI · Dr. Baranes'), f('place', 'NETWORK', 'Maine low-cost gauges')],
  '1:2'  : [f('datum', 'SATELLITE', 'SWOT passes'), f('key', 'GOAL', 'Stand in for survey?')],
  '2:0'  : [f('metric', '2022', '16 forecast points'), f('place', 'AGENCY', 'National Weather Service')],
  '2:1'  : [f('metric', 'NOAA COST', '$75k – $1M+ each'), f('metric', 'COUNT', '5 stations in Maine')],
  '2:2'  : [f('place', 'GAUGE', 'Machias (Jan 2024)'), f('metric', 'SURGE', '+30 cm over federal'), f('metric', 'DISTANCE', '20 km away')],
  '2:3'  : [f('key', 'BOTTLENECK', 'Manual crew survey'), f('datum', 'NEEDED', 'Exact sensor height')],
  '3:0'  : [f('datum', 'VAR d', 'Sensor → water distance'), f('key', 'MOUNT', 'Pier pointing down')],
  '3:1'  : [f('datum', 'VAR z', 'Sensor height on NAVD 88'), f('key', 'SOURCE', 'Survey crew supplies z')],
  '3:2'  : [f('datum', 'VAR h', 'Water height from orbit'), f('datum', 'SATELLITE', 'SWOT')],
  '3:3'  : [f('datum', 'EQUATION', 'h + d = z'), f('key', 'OVERPASS', 'Both read same water')],
  '3:4'  : [f('metric', 'TARGET BAR', '±5 cm on z'), f('key', 'PROTOCOL', 'Survey accuracy bar')],
  '4:0'  : [f('datum', 'CONTEXT', 'SWOT vs. water sensors')],
  '4:1'  : [f('place', 'STUDY', 'Hay et al. · Australia'), f('metric', 'MEAN / SD', '~1 cm avg · 3.3 cm spread')],
  '4:2'  : [f('place', 'STUDY', 'Fan et al. · U.S. East Coast'), f('metric', 'GAUGES', '12 NOAA · constant offset')],
  '4:3'  : [f('datum', 'STUDY', 'Ray et al. · altimetry'), f('key', 'USE', 'Caught datum steps')],
  '4:4'  : [f('key', 'OUR GAP', 'Set gauge level from orbit')],
  '5:0'  : [f('place', 'TRUTH', 'NOAA & USGS datums'), f('key', 'PIVOT', 'Compare published levels')],
  '5:1'  : [f('place', 'SUBSTITUTE', 'Portland NOAA (1 km)'), f('place', 'EXCLUDED', 'Upper Kennebec gauges')],
  '5:2'  : [f('datum', 'HIGH TRUST', 'Benchmark base station'), f('datum', 'LOWER TRUST', 'Real-time GPS network')],
  '5:3'  : [f('key', 'FORESHADOW', 'Lower-rated gauge flagged'), f('kaylee', 'NEXT', 'Kaylee · SWOT swaths')],
  '6:0'  : [f('metric', 'REPEAT', '21-day SWOT orbit'), f('place', 'COVERAGE', 'Nearly all Maine coast')],
  '6:1'  : [f('place', 'GAP', 'Kennebec under nadir track'), f('metric', 'LOOKS', '3,173 of 3,309 held')],
  '6:2'  : [f('place', 'SOURCES', 'NERACOOS · NOAA · USGS')],
  '6:3'  : [f('key', 'REPRODUCIBLE', 'Fresh clone fetches all')],
  '7:0'  : [f('metric', 'RADIUS', 'Within 5 km of gauge'), f('datum', 'FILTER', 'Seaward of coastline')],
  '7:1'  : [f('datum', 'REDUCTION', 'Median per overpass'), f('key', 'WHY', 'Resists stray outliers')],
  '7:2'  : [f('datum', 'DATUM', 'Ellipsoid → NAVD 88'), f('datum', 'CHAIN', 'NAD83 − Geoid18 + land'), f('emma', 'VARIABLE', 'h in Emma’s equation')],
  '7:3'  : [f('datum', 'RESIDUAL', 'SWOT − gauge at pass'), f('key', 'MATCH', 'Same instant in time')],
  '7:4'  : [f('datum', 'OFFSET', 'Median of residuals'), f('datum', 'SPREAD', 'MAD (median abs. dev.)')],
  '8:0'  : [f('place', 'ANCHORS', '5 NOAA agency stations'), f('datum', 'LOGIC', 'Offset belongs to SWOT')],
  '8:1'  : [f('metric', 'BIAS', '+3 cm SWOT median'), f('metric', 'RANGE', 'All 5 within 5 cm')],
  '8:2'  : [f('metric', 'DEPTH', '100+ passes per anchor'), f('metric', 'SPREAD', '3 – 4 cm MAD')],
  '8:3'  : [f('metric', 'YARDSTICK', 'Subtract 3 cm bias'), f('emma', 'NEXT', 'Emma · 17 target gauges')],
  '9:0'  : [f('metric', 'TARGETS', '17 low-cost gauges'), f('metric', 'ADJUSTED', '−3 cm SWOT bias')],
  '9:1'  : [f('metric', 'OFFSET', '10 of 17 within 5 cm'), f('metric', 'BOTH', '8 of 17 pass MAD too')],
  '9:2'  : [f('metric', 'MISSES', '9 miss on 1 or 2 bars')],
  '9:3'  : [f('place', 'SPREAD ONLY', 'Machias US · Bath'), f('place', 'OFFSET + MAD', 'Fore River · East Boothbay')],
  '9:4'  : [f('metric', 'OUTLIERS', '4 miss by tens of cm'), f('key', 'NEXT', 'Closer look at all 4')],
  '10:0' : [f('key', 'DIAGNOSIS', 'Not SWOT’s error at all')],
  '10:1' : [f('place', 'GAUGES', 'Stonington · Jordan’s Pier'), f('metric', 'OFFSET', '+80 cm & +73 cm vs Bar Harbor')],
  '10:2' : [f('place', 'GAUGE', 'Jonesport (Oct 20, 2025)'), f('metric', 'STEP', '39 cm drop · SWOT saw 40 cm')],
  '10:3' : [f('place', 'SITE', 'Lindsey Brook (under Main St)'), f('key', 'CAUSE', 'Not in harbor SWOT sees')],
  '10:4' : [f('datum', 'CHECK', 'SWOT processing versions'), f('metric', 'MAX SHIFT', '≤1.6 cm across gauges')],
  '10:5' : [f('place', 'CALLBACK', 'Stonington rated lower'), f('key', 'PAYOFF', 'SWOT flags bad datums now')],
  '11:0' : [f('datum', 'GOAL', 'Shrink per-pass error')],
  '11:1' : [f('metric', 'HELD', '4 of 27 (all fixed gauges)'), f('metric', 'FAILED', '16 didn’t hold up')],
  '11:2' : [f('datum', 'TESTED', 'Blewitt GNSS · Ray jumps'), f('metric', 'OPEN', '7 still open (partner gauges)')],
  '11:3' : [f('metric', 'FLOOR', '<0.8 cm gain undetectable'), f('datum', 'LIMIT', 'Shared pass error stays')],
  '11:4' : [f('key', 'DISCIPLINE', 'Pre-registered test bars'), f('emma', 'NEXT', 'Emma · network fit')],
  '12:0' : [f('datum', 'NEXT STEP', 'Joint network fit'), f('key', 'WHY', 'Separate SWOT vs. survey')],
  '12:1' : [f('datum', 'PER GAUGE', '1 unknown (sensor height)'), f('datum', 'PER PASS', '2 unknowns (offset + tilt)'), f('datum', 'TIE-IN', 'NOAA anchors → NAVD 88')],
  '12:2' : [f('datum', 'VALIDATION', 'Leave-one-gauge-out CV'), f('datum', 'BUDGET', '4 error sources split')],
  '12:3' : [f('place', 'LIMIT', 'Kennebec still outside swath')],
  '13:0' : [f('key', 'VERDICT', '~Half ready for orbit survey'), f('place', 'SITE', 'tidemark.fyi · 1-cmd replay')],
  '13:1' : [f('place', 'LIVE', 'tidemark.fyi')],
  '13:2' : [f('place', 'THANKS', 'Dr. Baranes & GMRI lab')]
}

/**
 * Returns the curated key facts for `chapter` and `beatIndex`.
 */
export function cueOf(chapter: Chapter, beatIndex: number): BeatCue {
  const facts = BEAT_CUES[`${chapter.n}:${beatIndex}`]
  if (facts) return { facts }
  return { facts: [f(chapter.speaker, 'BEAT', chapter.beats[beatIndex]!.name)] }
}
