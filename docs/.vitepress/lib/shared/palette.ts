import source from './palette.json' with { type: 'json' }

export type PaletteName = keyof typeof source.colors

export const PALETTE = source.colors as Record<PaletteName, string>
export const RAMPS   = source.ramps

const property = (name: string): string => `--tm-${name}`

export function paletteCss(palette: Record<string, string> = PALETTE): string {
  const lines = Object.entries(palette).map(([name, hex]) => `  ${property(name)}: ${hex};`)
  return `:root {\n${lines.join('\n')}\n}\n`
}

/**
 * A palette color as the custom property the site declares for it.
 */
export const swatch = (name: PaletteName): string => `var(${property(name)})`
