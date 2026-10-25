import { useElementBounding, useTimeoutFn }         from '@vueuse/core'
import type { ComputedRef, Ref, ShallowRef, VNode } from 'vue'
import { computed, defineComponent, h, mergeProps, reactive, ref, shallowRef, toRef, watch } from 'vue'

import * as emblems         from '../../../../lib/shared/identity/emblems.ts'
import { WIDGETS }          from '../../../../lib/shared/identity/schemas.ts'
import { DURATIONS }        from '../../../../lib/shared/drawing/timing.ts'
import { BrowserWindow }    from './browser.ts'
import { Choice }           from '../../../controls/choice.ts'
import { Grip, type Start } from '../../../controls/grip.ts'
import { Stack }            from '../../../controls/stack.ts'
import { everyValue }       from '../../../controls/values.ts'

type Path = emblems.EmblemPath

/**
 * What the widget holds while a reader sizes the marks, meaning the mark the
 * spotlight holds, the one the pointer or the focus rests on, each mark's size
 * and the grip resizing it, and each mark as the page draws it.
 */
interface Holding {
  drawn  : Readonly<Record<Path, ShallowRef<HTMLImageElement | undefined>>>
  grips  : Readonly<Record<Path, Grip>>
  held   : Ref<Path>
  peeked : Ref<Path | undefined>
  sizes  : Record<Path, number>
}

/**
 * Where the spotlight stands over the drawing, as the custom properties its
 * sheet reads, which it lacks until the held mark is measured, beside whether
 * it follows its mark directly, as it does while the mark grows or shrinks,
 * rather than gliding to it.
 */
interface Spot {
  placed   : ComputedRef<Readonly<Record<string, string>> | undefined>
  tracking : Ref<boolean>
}

/**
 * What the widget holds as it opens, the spotlight on the first mark the
 * palette files and every mark at the size it rests at.
 */
function atRest(): Holding {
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
 * The spotlight's handle, the held mark's grip, which a reader drags from its
 * corner or steps with the arrow keys, with the mark's size riding beside it.
 */
function handle({ grips, held, sizes }: Holding): VNode[] {
  const grip = grips[held.value]
  const size = Math.round(sizes[held.value])
  return [
    h('span', mergeProps(grip.slider, grip.track, { class: 'tm-emblems-handle' })),
    h('span', { 'aria-hidden': 'true', class: 'tm-emblems-readout' }, `${size} px`)
  ]
}

/**
 * One mark set in the scene at its size as its file draws it, which a reader
 * picks by clicking it and marks by pointing at it.
 */
function mark(path: Path, { drawn, held, peeked, sizes }: Holding): VNode[] {
  const kept = path === held.value
  return [h('img', {
    'alt'          : '',
    'aria-hidden'  : 'true',
    class          : ['tm-emblems-mark', { 'tm-emblems-dim': !kept, 'tm-emblems-held': kept }],
    'data-peeked'  : path === peeked.value ? '' : undefined,
    onClick        : () => { held.value = path },
    onPointerenter : () => { peeked.value = path },
    onPointerleave : () => { peeked.value = undefined },
    ref            : drawn[path],
    src            : emblems.SOURCES[path],
    style          : { [emblems.SIZES[path].side]: `${sizes[path]}px` }
  })]
}

/**
 * The names of the marks as one radio group, each one a reader points at to
 * mark it in the scene or picks to hold the spotlight on it.
 */
function names({ held, peeked }: Holding, picking: Choice<Path>): VNode {
  return h('div', mergeProps(picking.group, { 'aria-label': 'Marks', class: 'tm-emblems-names' }),
    emblems.PATHS.map(path => h('button', mergeProps(picking.option(path), {
      class          : 'tm-emblems-name',
      'data-peeked'  : path === peeked.value && path !== held.value ? '' : undefined,
      onBlur         : () => { peeked.value = undefined },
      onFocus        : () => { peeked.value = path },
      onPointerenter : () => { peeked.value = path },
      onPointerleave : () => { peeked.value = undefined },
      type           : 'button'
    }), emblems.named(path))))
}

/**
 * A button taking each mark back to the size it rests at, the one for the held
 * mark shown and the rest held in one stack beside it.
 */
function resets({ held, sizes }: Holding): VNode {
  return h(Stack, { class: 'tm-emblems-resets', shown: held.value }, () => emblems.PATHS.map(path =>
    h('button', {
      class   : 'tm-button tm-button-compact',
      key     : path,
      onClick : () => { sizes[path] = emblems.SIZES[path].shown },
      type    : 'button'
    }, `Reset ${emblems.named(path)}`)))
}

/**
 * A browser window drawn as a scene, with the favicon on its tab, the touch
 * icon among its favorites, the logo in its navigation bar, and the title on
 * its page, the window reading as one picture.
 */
const scene = (holding: Holding): VNode => h(BrowserWindow, {
  'aria-label' : 'A browser window showing each mark where the site sets it',
  role         : 'img'
}, {
  icon  : () => mark('docs/public/favicon.svg', holding),
  logo  : () => mark('docs/assets/logo.svg', holding),
  title : () => mark('docs/assets/title.svg', holding),
  touch : () => mark('docs/assets/touch.svg', holding)
})

/**
 * How far the pointer has moved since the drag started, down the page for a
 * height and across it for a width.
 */
const travel = (event: PointerEvent, start: Start, side: emblems.Side): number =>
  side === 'width' ? event.clientX - start.x : event.clientY - start.y

/**
 * The spotlight over the held mark, measured against the stage, which follows
 * the mark directly while it grows or shrinks and for a beat after, so the
 * spotlight never lags the mark it holds, and glides whenever another mark is
 * picked.
 */
function useSpot({ drawn, held, sizes }: Holding, stage: Ref<HTMLElement | undefined>): Spot {
  const framed   = reactive(useElementBounding(stage))
  const marked   = reactive(useElementBounding(() => drawn[held.value].value))
  const tracking = ref(false)
  const settling = useTimeoutFn(() => { tracking.value = false }, DURATIONS.settle, { immediate: false })
  watch(sizes, () => {
    tracking.value = true
    settling.start()
  })
  watch(held, () => {
    settling.stop()
    tracking.value = false
  })
  const placed = computed(() => marked.width > 0
    ? {
        '--tm-emblems-height' : `${marked.height}px`,
        '--tm-emblems-width'  : `${marked.width}px`,
        '--tm-emblems-x'      : `${marked.left - framed.left}px`,
        '--tm-emblems-y'      : `${marked.top - framed.top}px`
      }
    : undefined)
  return { placed, tracking }
}

/**
 * The marks' widget, a browser window drawn as a scene with each mark where the
 * site sets it, a spotlight holding the picked mark with the rest of the window
 * dimmed around it, and a handle on the spotlight's corner that resizes the
 * mark by dragging or by the arrow keys. Beneath it, the marks' names are one
 * radio group a reader points at or picks, beside a button taking the held mark
 * back to the size it rests at.
 */
export const Emblems = defineComponent({
  name: 'Emblems',

  setup(_, { slots }) {
    const kept                 = atRest()
    const picking              = new Choice(kept.held, emblems.PATHS)
    const stage                = shallowRef<HTMLElement>()
    const { placed, tracking } = useSpot(kept, stage)
    return () => h('div', {
      class: ['tm-emblems', { 'tm-emblems-dragging': kept.grips[kept.held.value].dragging.value }]
    }, [
      h('div', { class: 'tm-emblems-stage', ref: stage }, [
        scene(kept),
        h('div', {
          class         : ['tm-emblems-spot', { 'tm-emblems-tracking': tracking.value }],
          'data-placed' : placed.value ? '' : undefined,
          style         : placed.value
        }, handle(kept))
      ]),
      h('div', { class: 'tm-emblems-foot' }, [names(kept, picking), resets(kept)]),
      everyValue(slots.default)
    ])
  }
})
