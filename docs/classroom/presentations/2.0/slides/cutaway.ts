/**
 * The engineer's cutaway slide 3 draws on its blueprint ground: the pier in
 * wood over the seabed, the radar gauge on its arm, and the water the tide
 * moves through it.
 */
import type { Scene } from '../../beats/scene.ts'
import * as cues from './measurement-cues.ts'
import { SAID } from './measurement-said.ts'

/**
 * The cutaway's geometry: the deck and its piles, the sensor's column and its
 * mouth, the water's mean level, the datum, the seabed, the column each length
 * is dimensioned at, and the equation's row.
 */
export const G = {
  bed: 620,
  craft: 184,
  datum: 582,
  deck: [520, 800],
  deckY: 212,
  dim: { d: 912, h: 952, z: 992 },
  eq: { x: [112, 204, 296, 392, 484], y: 840 },
  piles: [552, 652, 752],
  sensor: { x: 836, y: 256 },
  surf: 428
} as const

/**
 * The pier as the change into the recorded talk's slide leaves it: until
 * `until` seconds into the first beat its water lies over everything drawn
 * under it and stands `tide` seconds along, nothing pings in the window, and
 * the gauge has no glint or light.
 */
export const HELD = { tide: 2.4, until: 2.32 } as const

/**
 * Whether the pier still stands as the change into the slide leaves it.
 */
export const held = (sc: Scene): boolean => cues.recorded(sc) && cues.since(sc, 0) < HELD.until

/**
 * The seconds the pier's water has run.
 */
export const tideTime = (sc: Scene): number => (held(sc) ? HELD.tide : cues.running(sc))

/**
 * The water's surface at `x`, its level moved by the tide and its crests by
 * the phase `phase`.
 */
export const surface = (x: number, level: number, phase: number): number =>
  level + 4 * Math.sin((x / 170) * 6.283 + phase) + 1.4 * Math.sin((x / 170) * 15.1 - phase * 1.7)

/**
 * The crest from `from` to `to`.
 */
export function crest(from: number, to: number, level: number, phase: number): string {
  let d = ''
  for (let x = from; x <= to + 12; x += 12)
    d += `${d ? 'L' : 'M'}${Math.min(x, to)} ${surface(Math.min(x, to), level, phase).toFixed(1)}`
  return d
}

/**
 * The blueprint's grid across the whole stage, a minor line every 20 and a
 * major every 100.
 */
export function grid(sc: Scene): void {
  let minor = ''
  let major = ''
  for (let x = 0; x <= 1600; x += 20) {
    if (x % 100) minor += `M${x} 0V900`
    else major += `M${x} 0V900`
  }
  for (let y = 0; y <= 900; y += 20) {
    if (y % 100) minor += `M0 ${y}H1600`
    else major += `M0 ${y}H1600`
  }
  sc.el('path', { class: 'tk-blue tk-blue-minor', d: minor })
  sc.el('path', { class: 'tk-blue tk-blue-major', d: major })
}

/**
 * The pier's wood: its deck, and each pile banded wet through the tide's reach
 * and grown over beneath it.
 */
function timber(sc: Scene): void {
  const { bed, deck, deckY, piles, sensor, surf } = G
  const reach = (surf - sensor.y) * 0.1 + 6
  const low = surf + reach
  const foot = bed + 16
  const wood = sc.g()
  sc.el('rect', { class: 'tk-wood', height: 22, width: deck[1] - deck[0], x: deck[0], y: deckY }, wood)
  for (const x of piles) {
    sc.el('rect', { class: 'tk-wood', height: foot - deckY - 22, width: 16, x, y: deckY + 22 }, wood)
    sc.el('rect', { class: 'tk-wet', height: 2 * reach, width: 16, x, y: surf - reach }, wood)
    let weed = `M${x} ${foot}V${low + 2}`
    let spots = ''
    for (let k = 0; k < 5; k++) {
      weed += `L${x + 4 * k} ${(low - 3 + (5 * ((k * 7 + x) % 3)) / 2).toFixed(1)}`
      spots += `M${x + 3 + ((k * 5 + x) % 11)} ${(low - 8 - k * 5).toFixed(1)}h1.6`
    }
    sc.el('path', { class: 'tk-growth', d: `${weed}V${foot}Z` }, wood)
    sc.el('path', { class: 'tk-spots', d: spots }, wood)
  }
}

/**
 * The datum's dash-dot line, with its name and the swell it gives as the name
 * is said.
 */
function datumLine(sc: Scene): void {
  const { datum } = G
  const line = cues.centered(sc.el('path', { class: 'tk-line tk-line-datum', d: `M0 ${datum}H1600` }))
  cues.cue(sc, 1, cues.into(1, SAID.navd + 0.4), cues.hop(0.7), q => {
    line.style.transform = `scale(${(1 + 0.02 * q).toFixed(4)})`
  })
}

/**
 * The pier in wood, the water over it, and the seabed, datum, and drawn lines
 * of its construction, all standing whole from the first beat.
 */
export function pier(sc: Scene): { surf: SVGPathElement; water: SVGPathElement } {
  const { bed, datum, deck, deckY, piles, sensor, surf } = G
  const line = (d: string, cls: string): SVGPathElement => sc.el('path', { class: `tk-line ${cls}`, d })
  timber(sc)
  const water = sc.el('path', { class: 'tk-water' })
  let hatch = ''
  for (let x = 16; x <= 1616; x += 22) hatch += `M${x} ${bed}l-16 22`
  const seabed = line(`M0 ${bed}H1600`, 'tk-line-bed')
  line(hatch, 'tk-line-hatch')
  datumLine(sc)
  const name = sc.text(96, datum - 16, 'NAVD 88', 'tk-label-ink tk-label-wide tk-halo')
  cues.rise(sc, 1, cues.into(1, SAID.navd - 0.2), name)
  line(`M${deck[0]} ${deckY}H${deck[1]}V${deckY + 22}H${deck[0]}Z`, 'tk-line-wood tk-line-deck')
  for (const x of piles) {
    const sides = `M${x} ${deckY + 22}V${bed + 16}M${x + 16} ${deckY + 22}V${bed + 16}`
    line(sides, 'tk-line-wood tk-line-pile')
  }
  const braceTop = deckY + 40
  const braceEnd = Math.min(surf - 40, deckY + 200)
  let braces = ''
  for (let i = 0; i < piles.length - 1; i++) {
    const a = piles[i]! + 16
    const b = piles[i + 1]!
    braces += `M${a} ${braceTop}L${b} ${braceEnd}M${b} ${braceTop}L${a} ${braceEnd}`
  }
  line(braces, 'tk-line-wood tk-line-brace')
  const armY = deckY + 11
  const arm = line(`M${deck[1]} ${armY}H${sensor.x + 18}M${sensor.x} ${armY}V${sensor.y - 26}`, '')
  const crestLine = sc.el('path', { class: 'tk-line tk-line-surface' })
  sc.tick(s => {
    if (held(s)) {
      if (sc.svg.lastChild !== crestLine) sc.svg.append(water, crestLine)
    } else if (water.nextSibling !== seabed) {
      seabed.before(water)
      arm.after(crestLine)
    }
  })
  return { surf: crestLine, water }
}

/**
 * The radar gauge on its arm, a clamp, a housing with a status light, and a
 * flared horn whose mouth stands at the sensor's level.
 */
export function gauge(sc: Scene): SVGCircleElement {
  const { x, y } = G.sensor
  const group = sc.g()
  sc.el('rect', { class: 'tk-ink-fill', height: 12, rx: 2.5, width: 14, x: x - 7, y: G.deckY + 5 }, group)
  sc.el('rect', { class: 'tk-gauge', height: 19, rx: 6, width: 34, x: x - 17, y: y - 31 }, group)
  const glint = sc.el('path', { class: 'tk-glint', d: `M${x - 11} ${y - 26.5}H${x + 3}` }, group)
  const light = sc.el('circle', { class: 'tk-light', cx: x + 9.5, cy: y - 22, r: 2.6 }, group)
  const horn = `M${x - 7} ${y - 12}H${x + 7}L${x + 13} ${y - 1}Q${x} ${y + 2.5} ${x - 13} ${y - 1}Z`
  sc.el('path', { class: 'tk-gauge', d: horn }, group)
  sc.el('ellipse', { class: 'tk-mouth', cx: x, cy: y - 1, rx: 12, ry: 2.4 }, group)
  sc.tick(s => {
    const visibility = held(s) ? 'hidden' : ''
    glint.style.visibility = visibility
    light.style.visibility = visibility
  })
  return light
}
