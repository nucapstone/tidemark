import { Accordion }                                                                    from '@tidemark/kit/controls'
import { useEventListener }                                                               from '@vueuse/core'
import { tv }                                                                             from 'tailwind-variants/lite'
import { type DefaultTheme, useData, withBase }                                           from 'vitepress'
import { computed, defineComponent, onMounted, shallowReactive, shallowRef, useTemplateRef, watch } from 'vue'

import * as cabinet                  from '../../../lib/shared/sandbox/cabinet.ts'
import { REPLAY, type Replayed }     from '../../../lib/shared/sandbox/replay.ts'
import { type Held, drawerOf, rise } from './drawer.tsx'
import { glass }                     from './glass.tsx'
import { type Reading, readingOf }   from './readout.tsx'

type Provenance = Parameters<typeof readingOf>[0]['provenance']
type Stamped    = cabinet.Drawer['visuals'][number]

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
 * another, each its preview card over its name, each card loaded only as
 * its drawer first draws out, and pressing one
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
    const opened            = shallowReactive(new Set<string>())
    const open              = shallowRef<string | null>(holding(first))
    const accordion         = new Accordion(computed({
      get : () => open.value === null ? [] : [open.value],
      set : next => { open.value = next[0] ?? null }
    }))
    const held: Held        = {
      accordion,
      lift: (visual, from) => {
        if (from && stage.value && box.value) rise(from, stage.value, box.value)
        held.lifted.value = visual
        held.open.value   = holding(visual)
        history.replaceState(history.state, '', withBase(cabinet.liftedAt(visual)))
      },
      lifted  : shallowRef(first),
      open    : open,
      opened  : opened,
      reading : reading
    }

    watch(held.open, key => { if (key !== null) opened.add(key) }, { immediate: true })
    onMounted(async () => {
      const reply    = await fetch(withBase(`/${REPLAY}`)).catch(() => null)
      replayed.value = reply?.ok ? await (reply.json() as Promise<Replayed>).catch(() => null) : null
    })
    useEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') held.open.value = null
    })

    return () => (
      <div class={PARTS.base()} ref='box'>
        {glass(held, () => stage.value)}
        <div {...accordion.root} class={PARTS.drawers()}>{drawers.map(drawer => drawerOf(held, drawer))}</div>
      </div>
    )
  }
})
