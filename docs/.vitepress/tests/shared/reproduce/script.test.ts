import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { type Inks, PALETTES } from '../../../lib/shared/reproduce/script.ts'
import { publicDir }           from '../../../lib/shared/site/paths.ts'

/**
 * The palette each `set --` in the setup script's `toned` sets, the light
 * ground's first, as `toned` writes each color it reads from them.
 */
function toned(): Inks[] {
  const script = fs.readFileSync(`${publicDir(import.meta.url)}/start`, 'utf8')
  return [...script.matchAll(/set -- ('[\d;]+'(?:[^\n]*\\\n)*[^\n]*)/gu)].map(([, list]) => {
    const [head, quiet, ink, ground, guide, over, bed, ...ends] = list!.match(/[\d;]+/gu)!
    const [red, green, blue, ...deep] = ends.map(Number)
    return {
      bed   : bed!,
      chip  : `1;38;2;${ground!};48;2;${ink!}`,
      deep  : [deep[0]!, deep[1]!, deep[2]!],
      guide : `1;38;2;${over!};48;2;${guide!}`,
      head  : head!,
      ink   : `1;38;2;${ink!}`,
      quiet : quiet!,
      shoal : [red!, green!, blue!]
    }
  })
}

describe('the setup script’s palette', () => {
  it('draws the session in the colors the script sets on a light ground and a dark one', () => {
    expect([PALETTES.light, PALETTES.dark]).toStrictEqual(toned())
  })
})
