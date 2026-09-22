import source              from './graph.json' with { type: 'json' }
import { type Slot, token } from './paint.ts'

/**
 * Which slot of the drawing vocabulary paints each mark, which is what makes
 * the colors come from the shared palette and follow the site's scheme without
 * this drawing keeping a palette of its own.
 *
 * The step kinds the package declares are the members other than the entry and
 * the two tides. The graph arrives as JSON, so the suite rather than the
 * compiler is what holds a kind the package adds to a slot that paints it.
 */
export const SLOT = {
  entry  : 'accent',
  from   : 'solve',
  into   : 'trace',
  object : 'pulse',
  table  : 'stand'
} as const satisfies Readonly<Record<string, Slot>>

/** Every mark the drawing paints, meaning the step kinds, the entry, and the two tides. */
export type Mark = keyof typeof SLOT

/**
 * The two marks that name a direction rather than something a step returns,
 * which the key draws as a ring and which no step ever carries.
 */
export const TIDES = ['from', 'into'] as const satisfies readonly Mark[]

/** What a step returns, which is what the package declares about it. */
type StepKind = Exclude<Mark, 'entry' | (typeof TIDES)[number]>

/** One step as the package declares it, written by the `docs:render` task. */
export interface Step {
  kind  : StepKind
  name  : string
  reads : readonly string[]
  says  : string
}

/** One dependency of one step, which is what a run is drawn for. */
export interface Edge {
  from : string
  to   : string
}

/**
 * Where a step sits once the graph has been laid out, which `Laid` carries.
 * The two edges are set beside the center, because the routing, the drawing,
 * and the tide each measure from a border rather than from the middle, and
 * nothing moves one afterwards, so the two cannot drift from the center they
 * were set from.
 */
export interface Seat {
  readonly depth : number
  readonly h     : number
  readonly left  : number
  readonly right : number
  readonly w     : number
  readonly x     : number
  readonly y     : number
}

/** The laid-out graph, as every seat and the plate that holds them. */
export interface Laid {
  at     : Map<string, Seat>
  bands  : Step[][]
  height : number
  steps  : readonly Step[]
  width  : number
}

export const STEPS = source as readonly Step[]

/**
 * How a step's box is drawn. The identifier is set in the monospace face the
 * site uses for one, whose advance is 0.6 em in JetBrains Mono and in every
 * face of the fallback stack, with the slack here covering the widest of them.
 */
export const BOX = { advance: 0.62, gutter: 18, height: 28, pad: 10, radius: 3, text: 11 } as const

/** The gutter between one layer of steps and the next, which every run turns in. */
export const GAP = 46

/** How far a run is held off each edge of the gutter it turns in. */
export const INSET = 9

/** How far the first layer sits below the top of the plate, and the margin at each side. */
const TOP = 16
export const EDGE = 10

/** How far a wash or a reachable area stands off the box it belongs to. */
export const HALO = 7

/** The step the graph holds under this name, or nothing where it holds none. */
export const by = (steps: readonly Step[], name: string): Step | undefined =>
  steps.find(step => step.name === name)

/**
 * Every run the graph declares, as a pair of step names.
 *
 * A read naming a step the graph does not declare draws no run, since the
 * plate holds nowhere to draw it from.
 */
export const edges = (steps: readonly Step[] = STEPS): Edge[] =>
  steps.flatMap(step => step.reads
    .filter(read => by(steps, read))
    .map(read => ({ from: read, to: step.name })))

/** The color a mark takes, as the custom property the theme resolves per scheme. */
export const ink = (mark: Mark): string => token(SLOT[mark])

/**
 * Every step the named one touches, meaning the steps it descends from, the
 * steps that descend from it, and the step itself.
 *
 * A read naming a step the graph does not declare is left out, so every name
 * this returns has a seat on the plate.
 *
 * Args:
 *   name  : The step a reader is holding.
 *   steps : The steps to search, which default to the ones the package declares.
 */
export function kin(name: string, steps: readonly Step[] = STEPS): Set<string> {
  const held = new Set([name])

  const up = (one: string): void => {
    by(steps, one)?.reads
      .filter(read => by(steps, read) && !held.has(read))
      .forEach(read => { held.add(read); up(read) })
  }
  const down = (one: string): void => {
    steps.forEach(step => {
      if (step.reads.includes(one) && !held.has(step.name)) { held.add(step.name); down(step.name) }
    })
  }

  up(name)
  down(name)
  return held
}

/** The marks the graph actually uses, which is what the key names. */
export const kinds = (steps: readonly Step[] = STEPS): Mark[] =>
  [...new Set(steps.map(markOf))].toSorted()

/** What the drawing says to a reader who cannot see it, counted rather than written down. */
export const label = (plan: Laid): string =>
  `The ${plan.steps.length} steps of the analysis graph in ${plan.bands.length} layers, `
  + `with ${edges(plan.steps).length} runs between them, `
  + 'each drawn from the step it leaves into the step it reaches'

/**
 * Gives every step a seat on a plate sized to hold them.
 *
 * The lane is made wide enough for the longest identifier the graph declares,
 * so the plate widens when a step with a longer name joins rather than the name
 * running into its own border. The plate is as tall as the layers make it, and
 * a graph declaring no step lays an empty plate rather than one measured from
 * nothing.
 */
export function laid(steps: readonly Step[] = STEPS): Laid {
  const bands   = layered(steps)
  const rows    = Math.max(1, bands.length)
  const widest  = Math.max(1, ...bands.map(band => band.length))
  const longest = Math.max(1, ...steps.map(step => step.name.length))
  const w       = Math.ceil(longest * BOX.text * BOX.advance) + BOX.pad * 2
  const lane    = w + BOX.gutter
  const width   = widest * lane + EDGE * 2
  const at      = new Map<string, Seat>()

  bands.forEach((band, index) => {
    const start = (width - band.length * lane) / 2
    band.forEach((step, place) => {
      const x = Math.round(start + place * lane + lane / 2)
      at.set(step.name, {
        depth : index,
        h     : BOX.height,
        left  : x - w / 2,
        right : x + w / 2,
        w,
        x,
        y     : TOP + index * (BOX.height + GAP)
      })
    })
  })

  return {
    at,
    bands,
    height : TOP + rows * (BOX.height + GAP) - GAP + TOP,
    steps,
    width
  }
}

/**
 * Sorts the steps into layers and into a place within each layer.
 *
 * A step sits one layer below the deepest step it reads, so the layer a step
 * lands in is read out of the declarations rather than assigned. Within a layer
 * the steps are ordered by the mean place of what they read, which keeps a run
 * from crossing the ones beside it more than it has to.
 */
export function layered(steps: readonly Step[] = STEPS): Step[][] {
  const depth = new Map<string, number>()

  const of = (name: string): number => {
    const known = depth.get(name)
    if (known !== undefined) return known
    depth.set(name, 0)
    const step = by(steps, name)
    const deep = step && step.reads.length > 0 ? 1 + Math.max(...step.reads.map(of)) : 0
    depth.set(name, deep)
    return deep
  }

  steps.forEach(step => of(step.name))

  const bands: Step[][] = []
  steps.forEach(step => (bands[depth.get(step.name)!] ??= []).push(step))

  const place = new Map<string, number>()

  const pull = (step: Step): number => {
    const above = step.reads.filter(read => place.has(read)).map(read => place.get(read)!)
    return above.length > 0
      ? above.reduce((sum, one) => sum + one, 0) / above.length
      : Number.MAX_SAFE_INTEGER
  }

  return bands.map((band, index) => {
    const row = index > 0 ? band.toSorted((one, two) => pull(one) - pull(two)) : band
    row.forEach((step, seat) => place.set(step.name, seat))
    return row
  })
}

/**
 * The mark a step is painted in, which is its kind except where it reads no
 * other step.
 *
 * A step reading nothing is an entry, meaning the analysis gets that result
 * from outside itself, and `reads` already says so rather than the package
 * declaring the same fact twice.
 */
export const markOf = (step: Step): Mark => step.reads.length > 0 ? step.kind : 'entry'
