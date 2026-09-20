import source from './palette.json' with { type: 'json' }

type Ramps = typeof source.ramps

type RampName = {
  [Color in keyof Ramps]: `${Color}-${keyof Ramps[Color] & string}`
}[keyof Ramps]

export type PaletteName = keyof typeof source.hues | keyof typeof source.neutrals | RampName

const steps = Object.entries(source.ramps).flatMap(([color, ramp]) =>
  Object.entries(ramp).map(([step, { hex }]) => [`${color}-${step}`, hex]))

export const PALETTE = {
  ...source.hues,
  ...source.neutrals,
  ...Object.fromEntries(steps)
} as Record<PaletteName, string>

export const RAMPS = source.ramps

export function paletteCss(palette: Record<string, string> = PALETTE): string {
  const lines = Object.entries(palette).map(([name, hex]) => `  --tm-${name}: ${hex};`)
  return `:root {\n${lines.join('\n')}\n}\n`
}
