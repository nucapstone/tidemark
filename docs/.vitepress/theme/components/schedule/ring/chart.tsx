import { flag }                                       from '@tidemark/kit/drawing'
import { tv }                                         from 'tailwind-variants/lite'
import { type PropType, defineComponent, ref, useId } from 'vue'

import { PLATE }                         from '../../../../lib/shared/schedule/ring.ts'
import { STEPPED, ground, said }         from './ground.tsx'
import { cards, marks }                  from './marks.tsx'
import * as picked                       from './picked.tsx'
import * as pointing                     from './pointing.tsx'
import { HOME, useView, viewOf, zoomed } from './view.ts'

/**
 * The plate, which takes the pointer's hand while it stands over a place.
 */
const PARTS = tv({
  base     : 'tr block h-auto w-full',
  variants : { pointer: { true: 'cursor-pointer' } }
})

/**
 * The coast on one plate, opening on the whole network beneath the half swaths
 * of every pass that covers a gauge. Picking a place zooms in on it, with the
 * ring the two half swaths cover around it and the passes near it lit, and
 * `leaving` shrinks the ring and zooms back out. A hovered or previewed place
 * is ringed on the plate and named on a card over it. It names a place under
 * the pointer as `hover` and writes a place pressed as `pick`.
 */
export const RingChart = defineComponent({
  emits : ['hover', 'pick'],
  name  : 'RingChart',
  props : {
    held      : Object as PropType<picked.Held>,
    hovered   : String,
    leaving   : Boolean,
    previewed : String
  },

  setup(props, { emit }) {
    const names = { hatch: useId(), inside: useId() }
    const plate = ref<SVGSVGElement>()
    const view  = useView(() => props.held && !props.leaving ? viewOf(pointing.AT.get(props.held.picked.station)!) : HOME)
    return () => {
      const held  = props.held && { ...props.held, leaving: props.leaving }
      const shown = { held, hovered: props.hovered, previewed: props.previewed }
      return [
        <svg
          {...pointing.pointedAt(plate, emit, () => view.value)}
          aria-label={said(held)}
          class={PARTS({ pointer: props.hovered !== undefined })}
          data-focus={flag(held?.focused !== undefined)}
          data-leaving={flag(props.leaving)}
          data-plate=''
          ref={plate}
          role='img'
          viewBox={`0 0 ${PLATE.width} ${PLATE.height}`}
        >
          <defs innerHTML={STEPPED} />
          {held ? picked.defined(held, names) : null}
          <g transform={zoomed(view.value)}>{ground(held, names)}</g>
          {marks(shown, view.value)}
        </svg>,
        ...cards(shown, view.value)
      ]
    }
  }
})
