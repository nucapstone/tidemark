import { useEventListener }                                              from '@vueuse/core'
import { tv }                                                            from 'tailwind-variants/lite'
import { type DefaultTheme, useData, withBase }                          from 'vitepress'
import { defineComponent, onMounted, shallowRef, useTemplateRef, watch } from 'vue'

import * as cabinet                        from '../../../lib/shared/sandbox/cabinet.ts'
import type { Replayed }                   from '../../../lib/shared/sandbox/replay.ts'
import type { Provenance, Stamped }        from '../../../lib/shared/sandbox/schemas.ts'
import { type Held, drawerOf, fill, rise } from './drawer.tsx'
import { glass }                           from './glass.tsx'
import { type Reading, readingOf }         from './readout.tsx'

/**
 * The cabinet's parts, the grid every row of the glass and every drawer's front
 * shares, and the drawers beneath the glass.
 */
const PARTS = tv({
  slots: {
    base    : 'relative mt-20 grid grid-cols-cabinet gap-x-16',
    drawers : 'col-span-full mt-16 grid grid-cols-subgrid gap-y-8'
  }
})()

/**
 * The sandbox's cabinet: the glass on top, where one visual that reads data
 * stands live beside what it reads, where it stands, and what the last replay
 * found for it, and beneath it a drawer for each part of the site holding such
 * a visual, its front labeled with the part's name and how many it holds.
 * Pressing a front draws its drawer out, the visuals inside arriving one after
 * another, each the picture its page renders over its name, and pressing one
 * lifts it onto the glass, its picture rising from the tray before the visual
 * draws there, its place in the tray left marked. One drawer stands open at a
 * time, Escape slides it shut, and the address becomes the visual's own, the
 * page the sandbox builds for it, which opens the cabinet with it lifted.
 */
export const Cabinet = defineComponent({
  setup() {
    const { params, theme } = useData<DefaultTheme.Config & { provenance: Provenance }>()
    const replayed          = shallowRef<Replayed | null>(null)
    const reading           = (): Reading => readingOf(theme.value, replayed.value)
    const drawers           = cabinet.drawersOf(reading().visuals)
    const holding           = (visual: Stamped): string => drawers.find(each => each.visuals.includes(visual))!.key
    const named             = reading().visuals.find(visual => visual.key === params.value?.[cabinet.LIFTED])
    const first             = named ?? reading().visuals[0]!
    const box               = useTemplateRef<HTMLElement>('box')
    const stage             = useTemplateRef<HTMLElement>('stage')
    const held: Held        = {
      lift: (visual, from) => {
        if (from && stage.value && box.value) rise(from, stage.value, box.value)
        held.lifted.value = visual
        held.open.value   = holding(visual)
        history.replaceState(history.state, '', withBase(cabinet.liftedAt(visual)))
      },
      lifted  : shallowRef(first),
      open    : shallowRef(holding(first)),
      reading : reading
    }

    watch(held.open, key => {
      const drawer = drawers.find(each => each.key === key)
      if (drawer && box.value) void fill(box.value, drawer)
    })
    onMounted(async () => {
      void fill(box.value!, drawers.find(drawer => drawer.key === held.open.value)!)
      const reply    = await fetch(withBase('/replay.json')).catch(() => null)
      replayed.value = reply?.ok ? await reply.json() as Replayed : null
    })
    useEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') held.open.value = null
    })

    return () => (
      <div class={PARTS.base()} ref='box'>
        {glass(held, () => stage.value)}
        <div class={PARTS.drawers()}>{drawers.map(drawer => drawerOf(held, drawer))}</div>
      </div>
    )
  }
})
