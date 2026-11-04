import { Grip, type Start }                                            from '@tidemark/kit/controls'
import { type Ref, type ShallowRef, reactive, ref, shallowRef, toRef } from 'vue'

import * as emblems from '../../../../lib/shared/identity/emblems.ts'
import { WIDGETS }  from '../../../../lib/shared/identity/schemas.ts'

export type Path = emblems.EmblemPath

/**
 * What the widget holds while a reader sizes the marks, meaning the mark the
 * spotlight holds, the one the pointer or the focus rests on, each mark's size
 * and the grip resizing it, and each mark as the page draws it.
 */
export interface Holding {
  drawn  : Readonly<Record<Path, ShallowRef<HTMLImageElement | undefined>>>
  grips  : Readonly<Record<Path, Grip>>
  held   : Ref<Path>
  peeked : Ref<Path | undefined>
  sizes  : Record<Path, number>
}

/**
 * What the widget holds as it opens, the spotlight on the first mark the
 * palette files and every mark at the size it rests at.
 */
export function atRest(): Holding {
  const sizes = reactive(emblems.eachMark(path => emblems.SIZES[path].shown))
  return {
    drawn  : emblems.eachMark(() => shallowRef<HTMLImageElement>()),
    grips  : emblems.eachMark(path => gripOn(path, toRef(sizes, path))),
    held   : ref(emblems.PATHS[0]!),
    peeked : ref(),
    sizes  : sizes
  }
}

/**
 * The grip resizing one mark, dragged down the page for a height and across it
 * for a width, or stepped with the arrow keys, between the least and the most
 * the palette lets a reader set the mark to.
 */
function gripOn(path: Path, size: Ref<number>): Grip {
  const { least, most, side } = emblems.SIZES[path]
  const gain                  = WIDGETS.emblems.gain[side]
  return new Grip(size, {
    fromPointer : (event, start) => Math.round(start.value + gain * travel(event, start, side)),
    label       : `${emblems.named(path)} ${side}`,
    max         : most,
    min         : least,
    step        : WIDGETS.emblems.steps[side],
    valueText   : at => `${Math.round(at)} pixels`
  })
}

/**
 * How far the pointer has moved since the drag started, down the page for a
 * height and across it for a width.
 */
const travel = (event: PointerEvent, start: Start, side: emblems.Side): number =>
  side === 'width' ? event.clientX - start.x : event.clientY - start.y
