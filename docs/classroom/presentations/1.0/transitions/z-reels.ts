/**
 * The transition after slide 3, z Reels In to the Goal: slide 3's bar for z
 * draws in from both ends like a tape running home and swells round into
 * slide 4's goal disk.
 */
import { type Point, lerp, node }   from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import { cubicInOut }               from '../../../../.vitepress/lib/shared/drawing/timing.ts'
import { opacityOf }                from '../../stage/svg.ts'
import { lengthsOf, widthOf }       from '../../transition/geometry.ts'
import { blend, colorOf, copyOf }   from '../../transition/look.ts'
import { type Reading, away, take } from '../../transition/take.ts'
import type { Moment }              from '../../transition/transition.ts'

/**
 * What the transition reads of both slides and draws in the veil: slide 3's
 * bar for z and its box, slide 4's disk, its middle, and its radius `R`, the
 * gauge's mark on it and the holder its copy grows in, the tape drawn between
 * them and the colors it turns through, and the disk's rim and faint fill.
 */
interface Parts {
  R      : number
  bar    : SVGRectElement
  box    : [x: number, y: number, w: number, h: number]
  disk   : SVGCircleElement
  faint  : number
  fill   : (share: number) => string
  middle : Point
  pip    : SVGGraphicsElement | null
  pose   : SVGTransform
  rim    : number
  tape   : SVGRectElement
}

/**
 * Reads both slides and draws the veil's parts, the gauge's mark copied into
 * a holder of its own.
 */
function parted({ from, layer, to }: Reading): Parts {
  const bar         = from.querySelector<SVGRectElement>('.tk-bar-z')!
  const disk        = to.querySelector<SVGCircleElement>('.tk-goal-disk')!
  const [cx, cy, R] = lengthsOf(disk.cx, disk.cy, disk.r)
  const pip         = to.querySelector<SVGGraphicsElement>('.tk-goal .tr-gauge-anchor')
  const look        = getComputedStyle(disk)
  const tape        = node('rect', { stroke: colorOf(disk, 'stroke') }, layer)
  const holder      = node('g', {}, layer)
  if (pip) copyOf(pip, to, holder)
  return {
    R      : R,
    bar    : bar,
    box    : lengthsOf(bar.x, bar.y, bar.width, bar.height),
    disk   : disk,
    faint  : Number(look.fillOpacity),
    fill   : blend(colorOf(bar, 'fill'), colorOf(disk, 'fill')),
    middle : [cx, cy],
    pip    : pip,
    pose   : holder.transform.baseVal.appendItem(from.createSVGTransform()),
    rim    : widthOf(disk),
    tape   : tape
  }
}

/**
 * The drawing of each moment: the ends running in and the middle gliding over
 * together, the swell starting before either is done, and the gauge's mark
 * growing in about the disk's middle.
 */
function reeling(parts: Parts): Moment {
  const { R, bar, box: [x, y, w, h], disk, faint, fill, middle: [cx, cy], pip, pose, rim, tape } = parts
  const scaled = tape.ownerSVGElement!.createSVGMatrix()
  return (t, incoming, out) => {
    away(bar)
    away(disk)
    away(pip)
    out.style.opacity         = opacityOf(1 - cubicInOut((t - 0.03) / 0.36))
    incoming.style.opacity    = opacityOf(cubicInOut((t - 0.48) / 0.42))
    const home                = cubicInOut((t - 0.04) / 0.5)
    const over                = cubicInOut((t - 0.08) / 0.54)
    const round               = cubicInOut((t - 0.36) / 0.44)
    const long                = lerp(w, 2 * R, home)
    const tall                = lerp(h, 2 * R, round)
    tape.x.baseVal.value      = lerp(x + w / 2, cx, over) - long / 2
    tape.y.baseVal.value      = lerp(y + h / 2, cy, over) - tall / 2
    tape.width.baseVal.value  = long
    tape.height.baseVal.value = tall
    tape.rx.baseVal.value     = Math.min(long, tall) / 2 * cubicInOut((t - 0.04) / 0.4)
    tape.style.fill           = fill(round)
    tape.style.fillOpacity    = opacityOf(lerp(1, faint, round))
    tape.style.strokeWidth    = `${(rim * round).toFixed(2)}px`
    const settle              = cubicInOut((t - 0.7) / 0.24)
    scaled.a                  = scaled.d = settle
    scaled.e                  = cx - settle * cx
    scaled.f                  = cy - settle * cy
    pose.setMatrix(scaled)
  }
}

export const Z_REELS = take({
  build    : reading => reeling(parted(reading)),
  cue      : 'bowFallB',
  cueAt    : 0,
  duration : 2000,
  name     : 'z Reels In to the Goal'
})
