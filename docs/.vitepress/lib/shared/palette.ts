import source from './palette.json' with { type: 'json' }

export type PaletteName = keyof typeof source.colors

export const PALETTE = source.colors as Record<PaletteName, string>
export const RAMPS   = source.ramps

export function paletteCss(palette: Record<string, string> = PALETTE): string {
  const lines = Object.entries(palette).map(([name, hex]) => `  --tm-${name}: ${hex};`)
  return `:root {\n${lines.join('\n')}\n}\n`
}
