import * as paint        from '../../drawing/paint.ts'
import * as recorder     from '../../drawing/recorder.ts'
import * as stripSchemas from './schemas.ts'
import * as svg          from '../../drawing/svg.ts'

/**
 * A carved face, its eyes either pointed or round and its mouth as the corners
 * of one outline, each in shares of the lantern's width from its middle.
 */
interface Carving {
  eyes  : 'pointed' | 'round'
  mouth : readonly svg.Point[]
}

/**
 * Each face `stripSchemas.CARVES` names, as `Carving` describes it.
 */
const CARVINGS: Readonly<Record<stripSchemas.Carve, Carving>> = {
  classic : {
    eyes  : 'pointed',
    mouth : [
      [-0.26, 0.06], [-0.13, 0.14], [0, 0.06], [0.13, 0.14], [0.26, 0.06], [0.14, 0.24], [0, 0.28],
      [-0.14, 0.24]
    ]
  },
  grin    : {
    eyes  : 'pointed',
    mouth : [
      [-0.32, 0.04], [-0.18, 0.1], [-0.12, 0.04], [-0.04, 0.1], [0.04, 0.04], [0.12, 0.1], [0.18, 0.04],
      [0.32, 0.04], [0.2, 0.24], [0, 0.3], [-0.2, 0.24]
    ]
  },
  round   : { eyes: 'round', mouth: [[-0.16, 0.1], [0.16, 0.1], [0.08, 0.2], [0, 0.22], [-0.08, 0.2]] }
}
/**
 * The three lobes of a lantern, each by its middle's offset and its half
 * width, in shares of the lantern's width.
 */
export const LOBES = [
  { across: 0.32, x: -0.24 },
  { across: 0.32, x: 0.24 },
  { across: 0.36, x: 0 }
] as const

/**
 * Where a lantern floats at one moment, on the surface under its middle,
 * leaning with the water's slope there.
 */
function floatAt(
  x                    : number,
  size                 : number,
  time                 : number,
  sea                  : stripSchemas.Sea,
  { lanterns, sample } : stripSchemas.Strip = stripSchemas.STRIP
): string {
  const [left, right] = [x - sample, x + sample].map(at => recorder.surfaceAt(at, time, sea))
  const lean          = Math.atan2(right! - left!, sample * 2) / svg.DEGREE
  const y             = recorder.surfaceAt(x, time, sea) + lanterns.sunk * size
  return `translate(${svg.xy([x, y])}) rotate(${svg.fmt(lean)})`
}

/**
 * An oval's outline as two arcs about the point it is given, each length a
 * share of `size`, so every mark of a lantern is a path its group moves whole.
 */
function oval([x, y]: svg.Point, across: number, down: number, size: number): string {
  const [left, right] = [svg.xy([(x - across) * size, y * size]), svg.xy([(x + across) * size, y * size])]
  const radii         = svg.xy([across * size, down * size])
  return `M${left} A${radii} 0 1 0 ${right} A${radii} 0 1 0 ${left} Z`
}

const scaled = (points: readonly svg.Point[], size: number): svg.Point[] =>
  points.map(([x, y]) => [x * size, y * size])

const shape = (mark: paint.Mark, d: string): string => svg.el('path', { class: paint.of(mark), d })

/**
 * One jack-o'-lantern's marks about its middle, three lobes of pumpkin under a
 * curled stem, with its face carved through to the flame.
 */
export function carved({ carve, size }: stripSchemas.Lantern): string[] {
  const { eyes, mouth } = CARVINGS[carve]
  const eye             = (side: number): string => shape('lantern-face', eyes === 'round'
    ? oval([side * 0.2, -0.08], 0.09, 0.09, size)
    : svg.polygon(scaled([[side * 0.3, -0.02], [side * 0.1, -0.02], [side * 0.2, -0.2]], size)))

  return [
    shape('lantern-stem', svg.trail(scaled([[-0.04, -0.38], [0.04, -0.52], [0.12, -0.58]], size))),
    ...LOBES.map(({ across, x }) => shape('lantern', oval([x, 0], across, 0.42, size))),
    eye(-1),
    eye(1),
    shape('lantern-face', svg.polygon(scaled(mouth, size)))
  ]
}

/**
 * Where every lantern floats at one moment, each at the place `lanternsAt`
 * gives it.
 */
export function floatsAt(
  time  : number,
  sea   : stripSchemas.Sea,
  strip : stripSchemas.Strip = stripSchemas.STRIP
): string[] {
  const at = lanternsAt(sea, strip)
  return strip.lanterns.at.map(({ size }, index) => floatAt(at[index]!, size, time, sea, strip))
}

/**
 * Where each lantern stands along the plate, midway between the place it
 * follows and the next one, so no pin, halo, or leg reaches it.
 */
export function lanternsAt(
  sea          : stripSchemas.Sea   = stripSchemas.SEA,
  { lanterns } : stripSchemas.Strip = stripSchemas.STRIP
): number[] {
  const places = recorder.passesAt(sea)
  return lanterns.at.map(({ after }) => places[after]! + recorder.spacing(sea) / 2)
}
