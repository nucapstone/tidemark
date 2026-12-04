import { describe, expect, it } from 'vitest'

import * as paint  from '../../../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import { PALETTE } from '../../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { Paints }  from '../../../../../docs/.vitepress/lib/shared/visual-cards/frame/paints.ts'

/**
 * A sheet as the site's build writes one, in layers, with a dark variant, a
 * custom property a mark's own classes declare, one its root declares, a color
 * mix, and a rule for a mark no card carries.
 */
const BUILT = `
@layer utilities {
  .tr-craft { fill: var(--tr-ground); stroke: var(--tr-ink); stroke-width: var(--tm-stroke-1\\.25) }
  :where(.dark, .dark *) .tr-pin { fill: var(--tr-accent) }
  @supports (color: color-mix(in lab, red, red)) { .tr-land { fill: color-mix(in oklch, var(--tr-shore) 38%, var(--tr-ground)) } }
}
:root { --tm-ring: #123456 }
.dark { --tm-ring: #654321 }
:is(.tm-pin, .tm-key).tr-anchor { --tm-stand: var(--tm-celadon) }
.tm-pin .tm-pin-seat { stroke: var(--tm-stand); fill: var(--tm-ring) }
.tm-absent { fill: red }
.tm-scheme { fill: light-dark(#ffffff, #000000) }
.tm-frame { --tm-edge: var(--tm-celadon) }
.tm-edge-line { stroke: var(--tm-edge) }
.tm-unread { stroke: var(--tm-nowhere); fill: #000 }
`

/**
 * The sheet a card carrying `classes` takes from `BUILT`, beside the class its
 * one group of marks takes.
 */
function sheeted(classes: string, slots = {}): { group: string, sheet: string } {
  const paints = new Paints(PALETTE['toronto-night'])
  const group  = paints.group(slots)
  return { group, sheet: paints.sheet(`<g class="${group}"><g class="${classes}"/></g>`, BUILT) }
}

describe('the paint a card resolves', () => {
  it('gives one class to every group naming the same slots and another to a group naming others', () => {
    const paints = new Paints(PALETTE.dark)
    expect([paints.group(), paints.group({}), paints.group({ ink: PALETTE.apricot })])
      .toStrictEqual(['tm-painted-0', 'tm-painted-0', 'tm-painted-1'])
  })

  it.each([
    { classes: 'tr-craft', found: `.tm-painted-0 .tr-craft{fill:${PALETTE['toronto-night']};stroke:${PALETTE.ground};stroke-width:1.25px}` },
    { classes: 'tr-pin', found: `.tm-painted-0 .tr-pin{fill:${PALETTE.apricot}}` }
  ])('reads each slot and declared value a rule for $classes reads, under the dark scheme', ({ classes, found }) => {
    expect(sheeted(classes).sheet).toBe(found)
  })

  it('works a color mix out to the sRGB color a renderer reads', () => {
    expect(sheeted('tr-land').sheet).toMatch(/^\.tm-painted-0 \.tr-land\{fill:#[0-9a-f]{6}\}$/u)
  })

  it('takes a slot a group names over the card’s own', () => {
    expect(sheeted('tr-craft', { ground: PALETTE['dark-sink'] }).sheet).toContain(`fill:${PALETTE['dark-sink']}`)
  })

  it('leaves out every rule for a mark the card does not carry', () => {
    expect(sheeted('tr-craft').sheet).not.toMatch(/tm-absent|tr-pin|tm-pin/u)
  })

  it('carries a custom property a mark’s own classes declare into the marks inside it, the root’s under the dark scheme', () => {
    expect(sheeted('tm-pin tr-anchor tm-pin-seat').sheet)
      .toContain(`.tm-painted-0 .tm-pin.tr-anchor .tm-pin-seat{stroke:${PALETTE.celadon};fill:#654321}`)
  })

})

describe('the custom properties a card’s paint reads', () => {
  it('takes the dark side of a color the scheme sets', () => {
    expect(sheeted('tm-scheme').sheet).toBe('.tm-painted-0 .tm-scheme{fill:#000}')
  })

  it('carries a custom property a mark declares into a mark inside it whose rule opens on other classes', () => {
    expect(sheeted('tm-frame tm-edge-line').sheet).toContain(`.tm-painted-0 .tm-frame .tm-edge-line{stroke:${PALETTE.celadon}}`)
  })

  it('leaves a declaration reading a custom property nothing declares unset, as a browser does', () => {
    expect(sheeted('tm-unread').sheet).toBe('.tm-painted-0 .tm-unread{fill:#000}')
  })

  it.each(paint.SLOTS.filter(slot => slot !== 'ground'))('paints the %s slot in the dark scheme’s color for it', slot => {
    expect(new Paints(PALETTE.dark).slots[slot]).toBe(PALETTE[paint.PAINTS.dark[slot]])
  })

  it('paints the ground slot in the paper the card’s marks stand on', () => {
    expect(new Paints(PALETTE.dark).slots.ground).toBe(PALETTE.dark)
  })
})
