import { type DeclaredName, PALETTE, type PaletteName, SERIES } from '../../identity/palette.ts'
import { mix }                                                  from '../../preview/elements.ts'

/**
 * The color each part of a visual's drawing takes on a card's night ground.
 */
export interface Pen {
  cold   : string
  faint  : string
  gauge  : string
  ink    : string
  land   : string
  mid    : string
  pass   : string
  pulse  : string
  quiet  : string
  sand   : string
  series : readonly string[]
  shore  : string
  solve  : string
  tile   : string
  trace  : string
  warm   : string
  water  : string
}

/**
 * The step each series color a card lifts is drawn at on the night, where the
 * series' own step reads too dark there.
 */
const LIFTED: Partial<Record<DeclaredName, PaletteName>> = {
  seacaller : 'seacaller-lift',
  toronto   : 'toronto-mid',
  ube       : 'ube-lift'
}
/**
 * The night every card stands on, and the dark sink it deepens toward.
 */
export const NIGHT = PALETTE['toronto-night']
export const SINK  = PALETTE['dark-sink']
/**
 * The color `name` takes on a card's dark paper, a step lighter where its own
 * shown step sits too dark there.
 */
export const lifted = (name: DeclaredName): string => PALETTE[LIFTED[name] ?? name]
/**
 * The colors a visual's drawing takes on its card's night, each hue itself or
 * its lifted step, its tiles lifted toward Toronto's deep step.
 */
export const PEN: Pen = {
  cold   : PALETTE['toronto-mid'],
  faint  : mix(PALETTE.muted, NIGHT, 0.28),
  gauge  : PALETTE.celadon,
  ink    : mix(PALETTE.ground, NIGHT, 0.82),
  land   : mix(SINK, NIGHT, 0.55),
  mid    : mix(PALETTE.muted, NIGHT, 0.45),
  pass   : PALETTE.apricot,
  pulse  : PALETTE['seacaller-lift'],
  quiet  : PALETTE['muted-lift'],
  sand   : PALETTE.cashmere,
  series : SERIES.map(lifted),
  shore  : PALETTE.cashmere,
  solve  : PALETTE['ube-lift'],
  tile   : mix(PALETTE['toronto-deep'], NIGHT, 0.5),
  trace  : PALETTE['toronto-pale'],
  warm   : PALETTE.apricot,
  water  : mix(PALETTE['toronto-deep'], NIGHT, 0.4)
}
