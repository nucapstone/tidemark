/**
 * The transition after slide 6, Bins Become Cards: the histogram's columns
 * gather into six blocks that fly to slide 7's grid and open into its cards,
 * and the other five then slide in under the first, the one slide 7 opens on.
 */
import * as svg                                  from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import { cubicInOut }                            from '../../../../.vitepress/lib/shared/drawing/timing.ts'
import * as schemas                              from '../../stage/schemas.ts'
import { opacityOf, uid }                        from '../../stage/svg.ts'
import { cutOut, lengthsOf }                     from '../../transition/geometry.ts'
import { blend, colorOf }                        from '../../transition/look.ts'
import { type Mask, type Reading, maskOf, take } from '../../transition/take.ts'
import type { Moment }                           from '../../transition/transition.ts'

/**
 * One of the histogram's beads drawn in the veil: where it stands, the slot it
 * pours into in its block, and how long after the others it sets off.
 */
interface Bead {
  dot  : SVGCircleElement
  slot : [number, number]
  wait : number
  x    : number
  y    : number
}

/**
 * A box as its left, its top, its width, and its height.
 */
type Boxed = readonly [x: number, y: number, w: number, h: number]

/**
 * What the transition reads of both slides and draws in the veil: the beads,
 * the blocks they pour into and the shapes that open from those into the
 * cards, each card's box, the cut that keeps a block under the first card,
 * and the mask slide 7 comes in through.
 */
interface Parts {
  all    : SVGRectElement
  beads  : Bead[]
  blocks : Boxed[]
  cards  : Boxed[]
  cut    : string
  first  : SVGRectElement
  mask   : Mask
  others : SVGGElement
  paper  : SVGRectElement
  shapes : SVGRectElement[]
}

/**
 * When each block lands on its card, as a share of the run.
 */
const LANDS = Array.from({ length: 6 }, (_, index) => 0.56 + index * 0.035)
/**
 * How many beads a block's row holds, and how far apart they stand.
 */
const ROW = { across: 17, slot: 5.6 } as const

/**
 * The drawing of each moment: the beads gathering into their blocks and
 * melting into them, and each block flying to its card, opening into it, and,
 * for the five behind the first, fanning out down and to the right like a
 * deck before squaring up under it.
 */
function dealing({ all, beads, blocks, cards, cut, first, mask, others, paper, shapes }: Parts): Moment {
  const water    = getComputedStyle(beads[0]!.dot).fill
  const fill     = blend(water, colorOf(paper, 'fill'))
  const edge     = blend(water, colorOf(paper, 'stroke'))
  const [fx, fy] = cards[0]!
  let melted     = false
  return (t, incoming, out) => {
    out.style.opacity = opacityOf(1 - cubicInOut((t - 0.02) / 0.22))
    const melt        = 1 - svg.clamp((t - 0.28) / 0.06)
    // Once the beads have melted into their blocks they are left alone.
    if (melt > 0 || !melted) {
      for (const bead of beads) {
        const gather              = cubicInOut((t - 0.03 - bead.wait) / 0.19)
        bead.dot.cx.baseVal.value = svg.lerp(bead.x, bead.slot[0], gather)
        bead.dot.cy.baseVal.value = svg.lerp(bead.y, bead.slot[1], gather) - Math.sin(Math.PI * gather) * 24
        bead.dot.style.opacity    = opacityOf(melt)
      }
      melted = melt <= 0
    }
    // The cut goes in once the first card has landed, when no block is over its place.
    others.setAttribute('clip-path', t >= LANDS[0]! ? cut : 'none')
    const square = 1 - cubicInOut((t - 0.84) / 0.14)
    const comes  = svg.clamp((t - 0.27) / 0.05)
    for (let index = 0; index < blocks.length; index++) {
      const block                = blocks[index]!
      const card                 = cards[index] ?? cards[0]!
      const shape                = shapes[index]!
      const f                    = cubicInOut((t - LANDS[index]! + 0.26) / 0.26)
      const tuck                 = index ? cubicInOut((t - LANDS[index]! - 0.03) / 0.2) : 0
      const arc                  = Math.sin(Math.PI * f) * 90
      const rose                 = svg.lerp(block[1], card[1], f) - arc
      const shown                = index ? comes : comes * (1 - svg.clamp((t - LANDS[0]! - 0.04) / 0.14))
      shape.x.baseVal.value      = svg.lerp(svg.lerp(block[0], card[0], f), fx + 9 * index * square, tuck)
      shape.y.baseVal.value      = svg.lerp(rose, fy + 9 * index * square, tuck)
      shape.width.baseVal.value  = svg.lerp(block[2], card[2], f)
      shape.height.baseVal.value = svg.lerp(block[3], card[3], f)
      shape.rx.baseVal.value     = svg.lerp(3, schemas.CARD.r, f)
      shape.style.fill           = fill(f)
      shape.style.stroke         = edge(f)
      shape.style.opacity        = opacityOf(shown)
    }
    first.style.opacity = opacityOf(cubicInOut((t - LANDS[0]!) / 0.14))
    all.style.opacity   = opacityOf(cubicInOut((t - 0.78) / 0.2))
    mask.on(incoming)
  }
}

/**
 * Reads both slides and draws the veil's parts, the second block nearest the
 * first, so each later one is set under the one before it, and the first
 * card's place cut out of the frame, so a block sliding in there goes under
 * it.
 */
function parted({ defs, from, layer, to }: Reading): Parts {
  const { beads, blocks } = poured(from, layer)
  const cards             = [...to.querySelectorAll<SVGRectElement>('.tk-finding rect.tk-card')]
    .map((card): Boxed => lengthsOf(card.x, card.y, card.width, card.height))
  const paper            = to.querySelector<SVGRectElement>('.tk-finding rect.tk-card')!
  const id               = uid('under')
  const [fx, fy, fw, fh] = cards[0]!
  svg.node('path', {
    'clip-rule' : 'evenodd',
    'd'         : cutOut(fx, fy, fw, fh)
  }, svg.node('clipPath', { clipPathUnits: 'userSpaceOnUse', id }, defs))
  const others = svg.node('g', {}, layer)
  const shapes = blocks.map((_, index) => {
    const shape = svg.node('rect', { 'stroke-width': 1.5 })
    if (index) others.prepend(shape)
    else layer.append(shape)
    return shape
  })
  const mask  = maskOf(defs)
  const first = svg.node('rect', {
    fill    : '#fff',
    height  : fh,
    opacity : 0,
    rx      : schemas.CARD.r,
    width   : fw,
    x       : fx,
    y       : fy
  }, mask.g)
  return { all: mask.whole(), beads, blocks, cards, cut: `url(#${id})`, first, mask, others, paper, shapes }
}

/**
 * The histogram's beads drawn in the veil, the columns, left to right, split
 * into six runs of about the same count, each poured into a block of its own
 * standing on the bins' axis.
 */
function poured(from: SVGSVGElement, layer: SVGGElement): { beads: Bead[], blocks: Boxed[] } {
  const shown = [...from.querySelectorAll<SVGCircleElement>('.tk-six-bead.on')]
  const nodes = shown.length > 0 ? shown : [...from.querySelectorAll<SVGCircleElement>('.tk-six-bead')]
  const beads = nodes
    .map((bead): Bead => {
      const [x, y] = [bead.cx.baseVal.value, bead.cy.baseVal.value]
      return {
        dot  : svg.node('circle', {
          cx   : x,
          cy   : y,
          fill : colorOf(nodes[0]!, 'fill'),
          r    : bead.r.baseVal.value
        }, layer),
        slot : [0, 0],
        wait : 0,
        x    : x,
        y    : y
      }
    })
    .toSorted((one, other) => one.x - other.x || other.y - one.y)
  const base   = Math.max(...beads.map(bead => bead.y)) + 3
  const axis   = from.querySelector<SVGLineElement>('.tk-six-axis')!
  const blocks = LANDS.map((_, index): Boxed => {
    const share  = (k: number): number => Math.round(k * beads.length / 6)
    const own    = beads.slice(share(index), share(index + 1))
    const [w, h] = [ROW.across * ROW.slot + 6, Math.max(1, Math.ceil(own.length / ROW.across)) * ROW.slot + 6]
    const x      = svg.lerp(axis.x1.baseVal.value, axis.x2.baseVal.value, (index + 0.5) / 6) - w / 2
    for (const [k, bead] of own.entries()) {
      const [column, row] = [k % ROW.across, Math.floor(k / ROW.across)]
      bead.slot = [x + 3 + (column + 0.5) * ROW.slot, base - 3 - (row + 0.5) * ROW.slot]
      bead.wait = 0.08 * k / own.length
    }
    return [x, base - h, w, h]
  })
  return { beads, blocks }
}

export const BINS_TO_CARDS = take({
  build    : reading => dealing(parted(reading)),
  cue      : 'woodKnocksC',
  cueAt    : 0,
  duration : 2200,
  name     : 'Bins Become Cards'
})
