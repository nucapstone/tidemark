import { DEGREE, type Point } from '@tidemark/kit/drawing'

import { rowsOf } from '../common/columns.ts'
import { figure } from '../common/lengths.ts'
import rendered   from '../../rendered/products.json' with { type: 'json' }

/**
 * A map of the water about the gauge, `tall` by `wide` pixels with the gauge
 * at its middle, `km` kilometers across.
 */
export interface Frame {
  readonly km   : number
  readonly tall : number
  readonly wide : number
}

/**
 * One product the fetch keeps as the page names it, beside the palette role
 * its marks take.
 */
export interface Product {
  readonly grid    : number
  readonly hue     : string
  readonly level   : Level
  readonly name    : string
  readonly part    : number
  readonly reach   : number
  readonly samples : Spots & { readonly step: readonly number[] }
  readonly served  : string
}

/**
 * One sample on a map, the step of color its value falls in and where it
 * stands.
 */
export interface Sample {
  readonly at   : Point
  readonly step : number
}

/**
 * A box of a map kept clear of its samples, in pixels from its upper left.
 */
interface Clear {
  readonly height : number
  readonly width  : number
  readonly x      : number
  readonly y      : number
}

/**
 * The level a product is of, as the record spells it.
 */
type Level = 'l2' | 'l3'

/**
 * How far east and north of the gauge each of a run of samples sits, in
 * meters.
 */
interface Spots {
  readonly east  : readonly number[]
  readonly north : readonly number[]
}

/**
 * The pass drawn, by its cycle, number, and gauge, beside how far its colors
 * run either side of the middle, in meters, and how many steps they take.
 */
export const { cycle: CYCLE, gauge: GAUGE, number: NUMBER, span: SPAN, steps: STEPS } = rendered
/**
 * The share of a grid step a dot's radius takes, and the least radius one is
 * drawn at, in pixels.
 */
const DOT = { least: 1.4, share: 0.36 } as const
/**
 * The palette role each product's marks take, in the order the record lists
 * the products.
 */
const HUES = ['toronto-shown', 'celadon-shown', 'apricot-shown'] as const
/**
 * What each level gives at a sample, and the figure its values are read as.
 */
export const LEVELS: Readonly<Record<Level, { is: string, name: string, read: (off: number) => string }>> = {
  l2: {
    is   : 'The height of the sea above the ellipsoid, in meters, the tides and mean sea surface still in it',
    name : 'Level 2',
    read : off => `${figure(rendered.middle + off, { places: 2, signed: true })} m`
  },

  l3: {
    is   : 'The anomaly left once the tides and mean sea surface are out and the pass is calibrated, '
         + 'in centimeters',
    name : 'Level 3',
    read : off => `${figure(off * 100, { places: 0, signed: true })} cm`
  }
}
/**
 * Who runs a service, as its name opens, such as `AVISO`.
 */
const OWNER = /^\S+(?='s )/u
/**
 * The room a map keeps clear of samples, in pixels, about the gauge's mark,
 * above it for its name, a letter of which spans twice `letter`, and in its
 * lower left for the bar marking a kilometer and its word.
 */
const ROOM = {
  bar    : { left: 4, over: 56, tall: 30 },
  letter : 4.8,
  mark   : 9,
  name   : { over: 32, under: 10 }
} as const
/**
 * The degrees the pass's grid is turned on a map, read from its direction
 * across the swath.
 */
export const TURN = (() => {
  const [east, north] = rendered.cross as [number, number]
  return Math.atan2(-north, east) / DEGREE
})()
/**
 * Sizes a map spanning `wide` by `tall` meters as its width in kilometers and
 * its height as a share of its width.
 */
const mapOf = ([wide, tall]: readonly number[]): { km: number, ratio: number } =>
  ({ km: wide! / 1000, ratio: tall! / wide! })
/**
 * The widest map the record holds samples for.
 */
export const WIDEST = mapOf(rendered.view)
/**
 * The narrowest map, a phone's, within which, its edge included, every
 * product of the record's pass holds a sample.
 */
export const NARROWEST = mapOf(rendered.narrowest)
/**
 * The products the fetch keeps, in the order the record lists them.
 */
export const PRODUCTS: readonly Product[] = rowsOf({
  ...rendered.products,
  hue   : HUES,
  level : rendered.products.level as Level[]
})
/**
 * The spacing of the coarsest grid, the cell each product's samples are
 * counted in.
 */
export const COARSE = Math.max(...PRODUCTS.map(row => row.grid))
/**
 * The size of the largest part a product keeps, in megabytes.
 */
export const MOST = Math.max(...PRODUCTS.map(row => row.part))
/**
 * The product the figure opens on, the one of Level 3.
 */
export const OPENS = PRODUCTS.find(row => row.level === 'l3')!
/**
 * How far from the gauge every product is kept, in meters.
 */
export const REACH = Math.max(...PRODUCTS.map(row => row.reach))

/**
 * Where on `frame` each of `spots` inside it stands, widened by `pad` pixels on
 * every side, beside its index.
 */
function placed({ east, north }: Spots, frame: Frame, pad: number): (readonly [at: Point, index: number])[] {
  const { tall, wide } = frame
  const scale          = scaleOf(frame)
  return east.flatMap((off, index) => {
    const [x, y] = [off * scale, north[index]! * scale]
    return Math.abs(x) < wide / 2 + pad && Math.abs(y) < tall / 2 + pad
      ? [[[wide / 2 + x, tall / 2 - y], index] as const]
      : []
  })
}

/**
 * The boxes `frame` keeps clear of samples, under the gauge's name, the gauge,
 * and the bar marking a kilometer.
 */
export function clearOf({ km, tall, wide }: Frame): readonly Clear[] {
  const { bar, letter, mark, name } = ROOM
  const half                        = named(GAUGE).length * letter
  return [
    { height: name.over - name.under, width: 2 * half, x: wide / 2 - half, y: tall / 2 - name.over },
    { height: 2 * mark, width: 2 * mark, x: wide / 2 - mark, y: tall / 2 - mark },
    { height: bar.tall, width: 2 * bar.left + wide / km + bar.over, x: bar.left, y: tall - bar.tall }
  ]
}

/**
 * The samples of `product` inside `frame`, widened by `pad` pixels on every
 * side.
 */
export const inFrame = ({ samples }: Product, frame: Frame, pad = 0): Sample[] =>
  placed(samples, frame, pad).map(([at, index]) => ({ at, step: samples.step[index]! }))

/**
 * The places on `frame`, clear of its boxes, of the Level 2 samples holding no
 * good Level 3 value.
 */
export const loneIn = (frame: Frame): Point[] => {
  const radius = radiusOf(OPENS.grid, frame)
  return placed(rendered.lone, frame, radius).map(([at]) => at).filter(at => isClear(at, radius, frame))
}

/**
 * Whether a dot of `radius` pixels at a place meets none of the boxes `frame`
 * keeps clear.
 */
export const isClear = ([x, y]: Point, radius: number, frame: Frame): boolean =>
  !clearOf(frame).some(box =>
    x + radius > box.x && x - radius < box.x + box.width
    && y + radius > box.y && y - radius < box.y + box.height)

/**
 * A gauge's name as a map sets it.
 */
export const named = (gauge: string): string => `${gauge} gauge`

/**
 * Who serves a product.
 */
export const ownerOf = ({ served }: Product): string => OWNER.exec(served)![0]

/**
 * The radius a dot of a grid spaced `grid` meters takes on `frame`.
 */
export const radiusOf = (grid: number, frame: Frame): number =>
  Math.max(DOT.least, grid * scaleOf(frame) * DOT.share)

/**
 * How many pixels a meter spans on `frame`.
 */
export const scaleOf = ({ km, wide }: Frame): number => wide / (km * 1000)

/**
 * A product's part as it reads in words.
 */
export const sizeOf = ({ part }: Product): string => `${figure(part)} MB`

/**
 * A distance in kilometers from a kilometer up, and in meters below it.
 */
export const spelled = (meters: number): string => meters < 1000 ? `${meters} m` : `${meters / 1000} km`
