import type { Chapter } from './stops.ts'

/**
 * Semantic highlight category for live talk-track captions and key-fact tokens.
 */
export type SemanticKind = 'datum' | 'emma' | 'james' | 'kaylee' | 'key' | 'metric' | 'place' | 'team'

/**
 * One key-fact token shown beneath a beat's spoken caption.
 */
export interface FactChip {
  readonly kind: SemanticKind
  readonly label: string
  readonly phrases: readonly string[]
  readonly value: string
}

/**
 * Curated beat-level metadata paired with a beat's spoken words.
 */
export interface BeatCue {
  readonly facts: readonly FactChip[]
}

const f = (kind: SemanticKind, label: string, value: string, ...phrases: string[]): FactChip => ({
  kind,
  label,
  phrases,
  value
})

/**
 * Curated beat-level key facts keyed by `slideNumber:beatIndex` (1-indexed slide,
 * 0-indexed beat). Each fact names the exact words it highlights in the caption.
 */
const BEAT_CUES: Readonly<Record<string, readonly FactChip[]>> = {
  '1:0': [
    f('team', 'TEAM', 'Emma · Kaylee · James', 'Emma Morse', 'Kaylee Faherty', 'James Parkington'),
    f('place', 'PROJECT', 'Tidemark', 'Tidemark')
  ],
  '1:1': [
    f('place', 'PARTNER', 'GMRI · Dr. Baranes', 'Dr. Hannah Baranes', 'Gulf of Maine Research Institute'),
    f('place', 'NETWORK', 'Maine low-cost gauges', "Maine's low-cost tide gauges")
  ],
  '1:2': [
    f('datum', 'SATELLITE', 'SWOT passes', 'SWOT'),
    f('key', 'GOAL', 'Stand in for survey?', 'stand in for the survey')
  ],
  '2:0': [
    f('metric', '2022', '16 forecast points', '16 forecast points'),
    f('place', 'AGENCY', 'National Weather Service', 'National Weather Service')
  ],
  '2:1': [
    f('metric', 'NOAA COST', '$75k – $1M+ each', '$75,000 to over a million dollars'),
    f('metric', 'COUNT', '5 stations in Maine', 'Maine has five')
  ],
  '2:2': [
    f('place', 'GAUGE', 'Machias (Jan 2024)', 'Machias'),
    f('metric', 'SURGE', '+30 cm over federal', '30 centimeters'),
    f('metric', 'DISTANCE', '20 km away', '20 kilometers')
  ],
  '2:3': [
    f('key', 'BOTTLENECK', 'Manual crew survey', 'a crew comes out'),
    f('datum', 'NEEDED', 'Exact sensor height', 'how high its sensor sits')
  ],
  '3:0': [
    f('datum', 'VAR d', 'Sensor → water distance', 'distance to the water'),
    f('key', 'MOUNT', 'Pier pointing down', 'pier pointing down')
  ],
  '3:1': [
    f('datum', 'VAR z', 'Sensor height on NAVD 88', "sensor's height on NAVD88"),
    f('key', 'SOURCE', 'Survey crew supplies z', 'survey crew supplies z')
  ],
  '3:2': [
    f('datum', 'VAR h', 'Water height from orbit', "water's height from orbit"),
    f('datum', 'SATELLITE', 'SWOT', 'SWOT')
  ],
  '3:3': [
    f('datum', 'EQUATION', 'h + d = z', 'h plus d equals z'),
    f('key', 'OVERPASS', 'Both read same water', 'both read the same water')
  ],
  '3:4': [
    f('metric', 'TARGET BAR', '±5 cm on z', 'within 5 centimeters'),
    f('key', 'PROTOCOL', 'Survey accuracy bar', 'survey protocol')
  ],
  '4:0': [f('datum', 'CONTEXT', 'SWOT vs. water sensors', 'SWOT against instruments')],
  '4:1': [
    f('place', 'STUDY', 'Hay et al. · Australia', 'Australia'),
    f('metric', 'MEAN / SD', '~1 cm avg · 3.3 cm spread', 'about a centimeter', '3.3 centimeters')
  ],
  '4:2': [
    f('place', 'STUDY', 'Fan et al. · U.S. East Coast', 'U.S. East Coast'),
    f('metric', 'GAUGES', '12 NOAA · constant offset', '12 NOAA gauges')
  ],
  '4:3': [
    f('datum', 'STUDY', 'Ray et al. · altimetry', 'altimetry'),
    f('key', 'USE', 'Caught datum steps', 'catch steps')
  ],
  '4:4': [f('key', 'OUR GAP', 'Set gauge level from orbit', "set a gauge's level from orbit")],
  '5:0': [
    f('place', 'TRUTH', 'NOAA & USGS datums', 'NOAA and USGS'),
    f('key', 'PIVOT', 'Compare published levels', 'published water level')
  ],
  '5:1': [
    f('place', 'SUBSTITUTE', 'Portland NOAA (1 km)', "Portland's NOAA station"),
    f('place', 'EXCLUDED', 'Upper Kennebec gauges', 'Kennebec')
  ],
  '5:2': [
    f('datum', 'HIGH TRUST', 'Benchmark base station', 'base station set on a benchmark'),
    f('datum', 'LOWER TRUST', 'Real-time GPS network', 'real-time GPS network')
  ],
  '5:3': [
    f('key', 'FORESHADOW', 'Lower-rated gauge flagged', 'one of the gauges SWOT flagged'),
    f('kaylee', 'NEXT', 'Kaylee · SWOT swaths', 'Kaylee')
  ],
  '6:0': [
    f('metric', 'REPEAT', '21-day SWOT orbit', '21 days'),
    f('place', 'COVERAGE', 'Nearly all Maine coast', 'Maine coast')
  ],
  '6:1': [
    f('place', 'GAP', 'Kennebec under nadir track', "gap under the satellite's track"),
    f('metric', 'LOOKS', '3,309 expected', '3,309 looks')
  ],
  '6:2': [f('metric', 'HELD', '3,173 of 3,309', '3,173'), f('place', 'SOURCE', 'NERACOOS', 'NERACOOS')],
  '6:3': [f('key', 'REPRODUCIBLE', 'Fresh clone fetches all', 'fresh clone')],
  '7:0': [
    f('metric', 'RADIUS', 'Within 5 km of gauge', 'within 5 kilometers'),
    f('datum', 'FILTER', 'Seaward of coastline', 'out to sea of the coastline')
  ],
  '7:1': [
    f('datum', 'REDUCTION', 'Median per overpass', 'median'),
    f('key', 'WHY', 'Resists stray outliers', 'stray samples')
  ],
  '7:2': [
    f('datum', 'DATUM', 'Ellipsoid → NAVD 88', 'ellipsoid', 'NAVD 88'),
    f(
      'datum',
      'CHAIN',
      'NAD83 − Geoid18 + land',
      'North American reference frame',
      "geoid's height",
      'land itself moves'
    ),
    f('emma', 'VARIABLE', 'h in Emma’s equation', "Emma's equation")
  ],
  '7:3': [
    f('datum', 'RESIDUAL', 'SWOT − gauge at pass', 'SWOT minus the gauge'),
    f('key', 'MATCH', 'Same instant in time', 'same moment')
  ],
  '7:4': [
    f('datum', 'OFFSET', 'Median of residuals', 'median of all its residuals'),
    f('datum', 'SPREAD', 'MAD (median abs. dev.)', 'median absolute deviation')
  ],
  '8:0': [
    f('place', 'ANCHORS', '5 NOAA agency stations', 'five NOAA stations'),
    f('datum', 'LOGIC', 'Offset belongs to SWOT', 'belongs to SWOT')
  ],
  '8:1': [
    f('metric', 'BIAS', '+3 cm SWOT median', '3 centimeters'),
    f('metric', 'RANGE', 'All 5 within 5 cm', 'within 5 centimeters')
  ],
  '8:2': [
    f('metric', 'DEPTH', '100+ passes per anchor', 'over a hundred passes'),
    f('metric', 'SPREAD', '3 – 4 cm MAD', 'three to four centimeters')
  ],
  '8:3': [
    f('metric', 'YARDSTICK', 'Subtract 3 cm bias', '3 centimeters'),
    f('emma', 'NEXT', 'Emma · 17 target gauges', 'Emma')
  ],
  '9:0': [
    f('metric', 'TARGETS', '17 low-cost gauges', '17 low-cost gauges'),
    f('metric', 'ADJUSTED', '−3 cm SWOT bias', '3 cm SWOT bias')
  ],
  '9:1': [
    f('metric', 'OFFSET', '10 of 17 within 5 cm', '10 of the 17'),
    f('metric', 'BOTH', '8 of 17 pass MAD too', '8 of those')
  ],
  '9:2': [f('metric', 'SPREAD', 'MAD within 5 cm', 'within 5')],
  '9:3': [
    f('place', 'SPREAD ONLY', 'Machias ultrasonic · Bath', 'ultrasonic gauge at Machias', 'Bath'),
    f('place', 'OFFSET + MAD', 'Fore River · Machias radar', 'Fore River', 'radar gauge', 'at Machias miss')
  ],
  '9:4': [
    f('metric', 'OUTLIERS', '4 miss by tens of cm', 'tens of centimeters'),
    f('key', 'NEXT', 'Closer look at all 4', 'closer look')
  ],
  '10:0': [f('key', 'DIAGNOSIS', 'Not SWOT’s error at all', 'turned out not to be SWOT at all')],
  '10:1': [
    f('place', 'GAUGES', 'Stonington · Jordan’s Pier', 'Stonington', "Jordan's Pier"),
    f('metric', 'OFFSET', '+80 cm & +73 cm vs Bar Harbor', '80', '73 centimeters')
  ],
  '10:2': [
    f('place', 'GAUGE', 'Jonesport (Oct 20, 2025)', 'Jonesport'),
    f('metric', 'STEP', '39 cm drop · SWOT saw 40 cm', '39 centimeters', '40 centimeter jump')
  ],
  '10:3': [
    f('place', 'SITE', 'Lindsey Brook (under Main St)', 'Lindsey Brook'),
    f('key', 'CAUSE', 'Not in harbor SWOT sees', 'not in the harbor SWOT sees')
  ],
  '10:4': [
    f('datum', 'CHECK', 'SWOT processing versions', 'processing changes'),
    f('metric', 'MAX SHIFT', '≤1.6 cm across gauges', '1.6 centimeters')
  ],
  '10:5': [
    f('place', 'CALLBACK', 'Stonington rated lower', 'Stonington'),
    f('key', 'PAYOFF', 'SWOT flags bad datums now', 'flag a gauge whose datum is wrong')
  ],
  '11:0': [f('datum', 'GOAL', 'Shrink per-pass error', 'per-pass error')],
  '11:1': [
    f('metric', 'HELD', '4 of 27 (all fixed gauges)', '4 held'),
    f('metric', 'FAILED', '16 didn’t hold up', "16 didn't hold up")
  ],
  '11:2': [
    f('datum', 'TESTED', 'Blewitt GNSS · Ray jumps', "Blewitt's GNSS land motion", 'Ray'),
    f('metric', 'OPEN', '7 still open (partner gauges)', '7 that are still open')
  ],
  '11:3': [
    f('metric', 'FLOOR', '<0.8 cm gain undetectable', '0.8 centimeters'),
    f('datum', 'LIMIT', 'Shared pass error stays', 'error a pass shares')
  ],
  '11:4': [
    f('key', 'DISCIPLINE', 'Pre-registered test bars', 'Writing every test bar down first'),
    f('emma', 'NEXT', 'Emma · network fit', 'Emma')
  ],
  '12:0': [
    f('datum', 'NEXT STEP', 'Joint network fit', 'network fit'),
    f('key', 'WHY', 'Separate SWOT vs. survey', "tell SWOT's error apart")
  ],
  '12:1': [
    f('datum', 'PER GAUGE', '1 unknown (sensor height)', 'one unknown'),
    f('datum', 'PER PASS', '2 unknowns (offset + tilt)', 'an offset and a tilt'),
    f('datum', 'TIE-IN', 'NOAA anchors → NAVD 88', 'NAVD88')
  ],
  '12:2': [
    f('datum', 'VALIDATION', 'Leave-one-gauge-out CV', 'leave out one gauge at a time'),
    f('datum', 'BUDGET', '4 error sources split', 'split the error by its sources')
  ],
  '12:3': [f('place', 'LIMIT', 'Kennebec still outside swath', 'Kennebec')],
  '13:0': [
    f('key', 'VERDICT', '~Half ready for orbit survey', 'about half the gauges'),
    f('place', 'SITE', 'tidemark.fyi · 1-cmd replay', 'tidemark.fyi')
  ],
  '13:1': [f('place', 'LIVE', 'tidemark.fyi', 'tidemark.fyi')],
  '13:2': [f('place', 'THANKS', 'Dr. Baranes & GMRI lab', 'Dr. Baranes')]
}

/**
 * Returns the curated key facts for `chapter` and `beatIndex`.
 */
export function cueOf(chapter: Chapter, beatIndex: number): BeatCue {
  const facts = BEAT_CUES[`${chapter.n}:${beatIndex}`]
  return { facts: facts ?? [] }
}
