import * as svg                 from '@tidemark/kit/drawing'
import type { ElementNode }     from '@vue/compiler-dom'
import { describe, expect, it } from 'vitest'

import { COASTLINE }         from '../../../../docs/.vitepress/lib/shared/gauges/map/coast.ts'
import { sites }             from '../../../../docs/.vitepress/lib/shared/gauges/map/stations.ts'
import { PALETTE }           from '../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { Plot }              from '../../../../docs/.vitepress/lib/shared/preview/plot.ts'
import { PREVIEW }           from '../../../../docs/.vitepress/lib/shared/preview/schemas.ts'
import * as markup           from '../../common/harness/markup.ts'
import { type Laid, worded } from '../../common/preview/preview.ts'

const SPEC   = PREVIEW.chart
const PLOT   = new Plot()
const LABELS = PLOT.labels
const RING   = svg.fmt(SPEC.arm * 0.375)
/**
 * Every element the chart's water draws.
 */
const WATER  = markup.elementsIn(PLOT.water).map(({ node }) => node)
/**
 * Every ring of the coastline lying wholly beyond the straight edge the chart
 * cuts Nova Scotia with.
 */
const BEYOND = COASTLINE.filter(ring =>
  Math.min(...ring.map(([longitude]) => longitude)) >= SPEC.cut.longitude
  && Math.max(...ring.map(([, latitude]) => latitude)) <= SPEC.cut.latitude)

/**
 * Whether an element is a gauge's cross, a group holding the ring at its
 * middle.
 */
const crossing = (node: ElementNode): boolean => node.tag === 'g' && node.children
  .some(child => 'tag' in child && child.tag === 'circle' && markup.attributeOf(child, 'r') === RING)

/**
 * Where every half degree from the first to the last of `span` stands, by
 * `spot`, between `from` and `length` past it.
 */
const halves = (
  span   : readonly number[],
  spot   : (degree: number) => number,
  from   : number,
  length : number
): number[] =>
  svg.range(span[0]!, span[1]!, SPEC.graticule)
    .map(spot)
    .filter(place => place > from && place < from + length)

/**
 * Whether an element is a box the graticule breaks around, its corners
 * rounded.
 */
const rounded = (child: ElementNode['children'][number]): boolean =>
  'tag' in child && markup.attributeOf(child, 'rx') !== undefined

/**
 * Where each line the graticule rules along `axis` stands, from the path it
 * draws, `V` reading each meridian's place across and `H` each parallel's
 * place down.
 */
const ruled = (drawn: readonly markup.Held[], axis: 'H' | 'V'): number[] =>
  markup.attributeOf(drawn.at(-1)!.node, 'd')!.split('M').filter(line => line.includes(axis))
    .map(line => markup.numbersOf(line)[axis === 'V' ? 0 : 1]!)

/**
 * The elements among the water's that trace the shore and carry `attribute`.
 */
const tracing = (attribute: string): ElementNode[] => WATER.filter(node =>
  markup.attributeOf(node, 'd') === PLOT.shore && markup.attributeOf(node, attribute) !== undefined)

/**
 * The turn each label ending in `ending` takes.
 */
const turnsOf = (ending: string): unknown[] => LABELS
  .filter(label => worded(label)[0]!.endsWith(ending))
  .map(label => (label as Laid).props.style!.transform)

/**
 * The whole degrees `degrees` names, in order.
 */
const wholes = (degrees: readonly { label: string }[]): number[] =>
  degrees.map(({ label }) => Number(label.replace(/°[NW]$/u, '')))

describe('the chart’s gauges', () => {
  const crosses = markup.elementsIn(PLOT.crosses.join('')).map(({ node }) => node).filter(crossing)
  const removed = sites().filter(site => site.some(one => one.retired)).length

  it('marks every place a gauge stands with a surveyor’s cross lifted off the coast', () => {
    expect(crosses).toHaveLength(sites().length * 2 - removed)
  })

  it('dashes the cross of each gauge NOAA has removed', () => {
    expect(crosses.filter(node => markup.attributeOf(node, 'stroke-dasharray'))).toHaveLength(removed)
  })
})

describe('the chart’s water', () => {
  it('draws the shore in Cashmere over the land on the darkest ground', () => {
    expect(tracing('fill').map(node => markup.attributeOf(node, 'fill')))
      .toStrictEqual([PALETTE['dark-sink'], 'none'])
    expect(markup.attributeOf(tracing('fill').at(-1)!, 'stroke')).toBe(PALETTE.cashmere)
  })

  it('steps a band out from the shore for each band the chart declares', () => {
    expect(tracing('stroke-width')).toHaveLength(SPEC.bands.length + 1)
  })

  it('leaves out every ring of the coastline beyond the straight edge it cuts Nova Scotia with', () => {
    expect(BEYOND.length).toBeGreaterThan(0)
    expect(PLOT.shore.match(/M/gu)).toHaveLength(COASTLINE.length - BEYOND.length)
  })
})

describe('the chart’s graticule', () => {
  const clear: svg.Box[]          = [[400, 300, 200, 80], [100, 100, 50, 50]]
  const drawn                     = markup.elementsIn(PLOT.graticule(clear))
  const [left, top, across, down] = PLOT.frame

  it('breaks around each box the lettering stands in', () => {
    const mask = drawn.find(({ node }) => node.tag === 'mask')!
    expect(mask.node.children.filter(rounded)).toHaveLength(clear.length)
  })

  it.each([
    { axis: 'V' as const, kind: 'meridian', lines: halves(PLOT.spans[0], PLOT.meridian, left, across) },
    { axis: 'H' as const, kind: 'parallel', lines: halves(PLOT.spans[1], PLOT.parallel, top, down)    }
  ])('rules a $kind every half degree inside the neatline', ({ axis, lines }) => {
    expect(lines.length).toBeGreaterThan(2)
    expect(ruled(drawn, axis)).toStrictEqual(lines.map(line => expect.closeTo(line, 0)))
  })
})

describe('the whole degrees the neatline ticks', () => {
  const [longitudes, latitudes]   = PLOT.degrees
  const [left, top, across, down] = PLOT.frame

  it.each([
    { degrees: longitudes, kind: 'longitude', step: -1 },
    { degrees: latitudes,  kind: 'latitude',  step: 1  }
  ])('run one degree apart in $kind', ({ degrees, step }) => {
    const named = wholes(degrees)
    expect(named).toStrictEqual(named.map((_, index) => named[0]! + index * step))
  })

  it('stand clear of the neatline’s corners', () => {
    expect([
      ...longitudes.map(({ along }) => [along - left, left + across - along]),
      ...latitudes.map(({ along }) => [along - top, top + down - along])
    ].flat().filter(clearance => clearance <= SPEC.corner)).toStrictEqual([])
  })

  it('stand where the meridian or the parallel of each one meets the frame', () => {
    expect(longitudes.map(({ along }) => along))
      .toStrictEqual(wholes(longitudes).map(west => PLOT.meridian(-west)))
    expect(latitudes.map(({ along }) => along)).toStrictEqual(wholes(latitudes).map(PLOT.parallel))
  })
})

describe('the neatline’s labels', () => {
  const [longitudes, latitudes] = PLOT.degrees

  it.each([
    { degrees: longitudes, ending: '°W' },
    { degrees: latitudes,  ending: '°N' }
  ])('label each whole degree in $ending once on either side of the card', ({ degrees, ending }) => {
    expect(LABELS.flatMap(label => worded(label)).filter(words => words.endsWith(ending)))
      .toStrictEqual(degrees.flatMap(({ label }) => [label, label]))
  })

  it('run a longitude’s label level and turn a latitude’s to run up the side it stands on', () => {
    expect([new Set(turnsOf('°W')), new Set(turnsOf('°N'))])
      .toStrictEqual([new Set(['rotate(0deg)']), new Set(['rotate(-90deg)', 'rotate(90deg)'])])
  })
})

describe('the neatline', () => {
  const drawn = markup.elementsIn(PLOT.neatline)
  const ticks = drawn.at(-1)!.node

  it('ticks every whole degree across the scale on both sides it crosses', () => {
    const [longitudes, latitudes] = PLOT.degrees
    expect(markup.attributeOf(ticks, 'd')!.match(/M/gu))
      .toHaveLength((longitudes.length + latitudes.length) * 2)
  })

  it('fills the margin outside its inner rule in the land’s color', () => {
    expect(markup.attributeOf(drawn[0]!.node, 'fill-rule')).toBe('evenodd')
  })
})
